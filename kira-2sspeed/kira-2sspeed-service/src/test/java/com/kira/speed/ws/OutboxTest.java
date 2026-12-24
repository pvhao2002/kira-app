package com.kira.speed.ws;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Timeout(10)
class OutboxTest {
    /** A connection that takes one message per permit, like a phone on a bad network. */
    private static final class SlowSink implements Outbox.Sink {
        final Semaphore permits = new Semaphore(0);
        final CountDownLatch busy = new CountDownLatch(1);
        final CountDownLatch closed = new CountDownLatch(1);
        final List<Object> written = new CopyOnWriteArrayList<>();
        volatile String reason;
        volatile boolean broken;

        @Override
        public void text(Object message) throws IOException {
            write(message);
        }

        @Override
        public void binary(byte[] frame) throws IOException {
            write("snapshot " + frame[0]);
        }

        private void write(Object what) throws IOException {
            busy.countDown();
            permits.acquireUninterruptibly();
            if (broken) throw new IOException("reset");
            written.add(what);
        }

        @Override
        public void close(String reason) {
            this.reason = reason;
            closed.countDown();
        }
    }

    private final SlowSink sink = new SlowSink();
    private final Outbox outbox = new Outbox(sink);

    @AfterEach
    void stop() {
        sink.permits.release(10_000);
        outbox.stop();
    }

    private void waitFor(int messages) throws InterruptedException {
        while (sink.written.size() < messages) Thread.sleep(1);
    }

    @Test
    void aStalledConnectionGetsEveryTextInOrderButOnlyTheNewestSnapshot() throws Exception {
        outbox.send("a");
        assertTrue(sink.busy.await(5, TimeUnit.SECONDS)); // stuck on "a"
        for (byte i = 1; i <= 50; i++) outbox.snapshot(new byte[]{i});
        outbox.send("b");
        outbox.snapshot(new byte[]{99});
        outbox.send("c");
        sink.permits.release(100);
        waitFor(4);
        assertEquals(List.of("a", "snapshot 99", "b", "c"), sink.written);
        outbox.snapshot(new byte[]{7});
        waitFor(5);
        assertEquals("snapshot 7", sink.written.get(4));
    }

    @Test
    void theCallerNeverWaits() {
        long start = System.nanoTime();
        for (int i = 0; i < 100_000; i++) outbox.snapshot(new byte[]{1});
        for (int i = 0; i < 200; i++) outbox.send(i);
        assertTrue(System.nanoTime() - start < 2_000_000_000L);
    }

    @Test
    void aConnectionThatFallsHopelesslyBehindIsClosed() throws Exception {
        for (int i = 0; i < 300; i++) outbox.send(i);
        assertTrue(sink.closed.await(5, TimeUnit.SECONDS));
        assertEquals("slow", sink.reason);
    }

    @Test
    void closingTellsTheOtherSideWhy() throws Exception {
        outbox.close("replaced");
        assertTrue(sink.closed.await(5, TimeUnit.SECONDS));
        assertEquals("replaced", sink.reason);
        outbox.send("too late");
        sink.permits.release(10);
        Thread.sleep(50);
        assertTrue(sink.written.isEmpty());
    }

    @Test
    void aBrokenConnectionEndsQuietly() throws Exception {
        sink.broken = true;
        outbox.send("a");
        sink.permits.release(1);
        assertTrue(sink.closed.await(5, TimeUnit.SECONDS));
        assertFalse(sink.written.contains("a"));
    }
}

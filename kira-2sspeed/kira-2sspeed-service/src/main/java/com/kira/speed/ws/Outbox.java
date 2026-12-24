package com.kira.speed.ws;

import com.kira.speed.race.Outbound;

import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Writes to one connection from a virtual thread of its own. The game loop only drops things off here, so a phone on a
 * bad network slows down nobody but itself, and when it catches up it sees where the cars are now, not where they were.
 */
final class Outbox implements Outbound {
    /** The connection itself. Everything here may block. */
    interface Sink {
        void text(Object message) throws IOException;

        void binary(byte[] frame) throws IOException;

        void close(String reason);
    }

    private static final int MAX_WAITING = 256;
    /** Stands in the queue for "whatever snapshot is newest by then". */
    private static final Object SNAPSHOT = new Object();
    private static final Object END = new Object();

    private final Sink sink;
    private final BlockingQueue<Object> queue = new ArrayBlockingQueue<>(MAX_WAITING);
    private final AtomicReference<byte[]> newest = new AtomicReference<>();
    private final AtomicBoolean closed = new AtomicBoolean();
    private final Thread writer;

    Outbox(Sink sink) {
        this.sink = sink;
        this.writer = Thread.ofVirtual().name("ws-writer").start(this::write);
    }

    @Override
    public void send(Object message) {
        if (!closed.get() && !queue.offer(message)) close("slow");
    }

    @Override
    public void snapshot(byte[] frame) {
        if (closed.get() || newest.getAndSet(frame) != null) return;
        if (!queue.offer(SNAPSHOT)) close("slow");
    }

    @Override
    public void close(String reason) {
        if (!closed.compareAndSet(false, true)) return;
        // Not interrupted: cutting a message in half would lose the close code, and with it the reason.
        queue.clear();
        queue.offer(END);
        Thread.ofVirtual().name("ws-closer").start(() -> sink.close(reason));
    }

    /** The connection is gone; nothing more to write. */
    void stop() {
        closed.set(true);
        writer.interrupt();
    }

    private void write() {
        try {
            while (!closed.get()) {
                Object next = queue.take();
                if (next == END) return;
                if (next == SNAPSHOT) sink.binary(newest.getAndSet(null));
                else sink.text(next);
            }
        } catch (InterruptedException e) {
            // closed or stopped
        } catch (IOException | RuntimeException e) {
            close("broken");
        }
    }
}

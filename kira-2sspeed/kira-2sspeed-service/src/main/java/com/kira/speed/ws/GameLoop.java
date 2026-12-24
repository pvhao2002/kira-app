package com.kira.speed.ws;

import com.kira.speed.race.Rooms;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/** The one thread that is allowed to touch {@link Rooms}. */
@Component
class GameLoop {
    private static final Logger log = LoggerFactory.getLogger(GameLoop.class);
    private static final long TICK_MS = 50;

    private final Rooms rooms;
    private final ScheduledExecutorService thread =
            Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().name("game-loop").factory());

    GameLoop(LongSupplier clock, @Value("${app.room-letter}") String roomLetter) {
        rooms = new Rooms(clock, new SecureRandom(), roomLetter);
        every(TICK_MS, () -> rooms.tick());
    }

    void run(Consumer<Rooms> action) {
        try {
            thread.execute(guarded(() -> action.accept(rooms)));
        } catch (RejectedExecutionException e) {
            // shutting down
        }
    }

    void every(long ms, Runnable action) {
        thread.scheduleAtFixedRate(guarded(action), ms, ms, TimeUnit.MILLISECONDS);
    }

    /** An exception would silently end the schedule, and with it every race. */
    private static Runnable guarded(Runnable action) {
        return () -> {
            try {
                action.run();
            } catch (RuntimeException e) {
                log.error("Game loop step failed", e);
            }
        };
    }

    @PreDestroy
    void stop() {
        thread.shutdownNow();
    }
}

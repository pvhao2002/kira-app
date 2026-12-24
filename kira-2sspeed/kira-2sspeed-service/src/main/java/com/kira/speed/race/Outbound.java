package com.kira.speed.race;

/**
 * The way back to one connection. Called from the game loop, so none of these may ever block: a slow player must not
 * hold up anyone else.
 */
public interface Outbound {
    /** A control message: delivered, and in order. */
    void send(Object message);

    /** Car states: replaces an older snapshot that has not been written yet. */
    void snapshot(byte[] frame);

    void close(String reason);
}

package com.kira.speed.race;

import java.lang.invoke.MethodHandles;
import java.lang.invoke.VarHandle;
import java.nio.ByteOrder;

/** Binary car states; the layout is in {@code docs/protocol.md}. */
public final class Frames {
    public static final int STATE_BYTES = 36;
    private static final int HEADER_BYTES = 4;
    private static final byte STATE = 1;
    private static final byte SNAPSHOT = 2;
    private static final int PROGRESS_AT = 32;
    private static final float MAX_SPEED = 150;
    /** Metres within which somebody is caught, and seconds a state is carried on at most. */
    private static final double ALONG = 5.2;
    private static final double ACROSS = 2.6;
    private static final double ABOVE = 2.5;
    private static final double MAX_AHEAD = 0.5;
    private static final VarHandle FLOAT = MethodHandles.byteArrayViewVarHandle(float[].class, ByteOrder.LITTLE_ENDIAN);

    private Frames() {
    }

    /** False for anything that could not come from a car on a track, so it never reaches other players. */
    static boolean plausible(byte[] frame) {
        if (frame.length != STATE_BYTES || frame[0] != STATE) return false;
        for (int at = 4; at < STATE_BYTES; at += 4) {
            if (!Float.isFinite(at(frame, at))) return false;
        }
        return Math.abs(at(frame, 8)) <= 20_000 && Math.abs(at(frame, 16)) <= 20_000
                && Math.abs(at(frame, 12)) <= 5_000
                && Math.hypot(at(frame, 20), at(frame, 24)) <= MAX_SPEED
                && Math.abs(at(frame, PROGRESS_AT)) <= 100;
    }

    static float progress(byte[] frame) {
        return at(frame, PROGRESS_AT);
    }

    /**
     * Whether a vehicle touches another one at race time {@code ms}, or nearly: each goes on from where it was last seen.
     * {@code src/sim/hunt.ts} has the same.
     */
    static boolean reaches(byte[] by, byte[] other, double ms) {
        double dx = ahead(other, 8, 20, ms) - ahead(by, 8, 20, ms);
        double dz = ahead(other, 16, 24, ms) - ahead(by, 16, 24, ms);
        double sin = Math.sin(at(by, 28));
        double cos = Math.cos(at(by, 28));
        double along = (dx * sin + dz * cos) / ALONG;
        double across = (dx * cos - dz * sin) / ACROSS;
        return along * along + across * across < 1 && Math.abs(at(other, 12) - at(by, 12)) < ABOVE;
    }

    private static double ahead(byte[] frame, int place, int speed, double ms) {
        return at(frame, place) + at(frame, speed) * Math.clamp((ms - at(frame, 4)) / 1000, 0, MAX_AHEAD);
    }

    private static float at(byte[] frame, int offset) {
        return (float) FLOAT.get(frame, offset);
    }

    /** Joins the first {@code count} states into one frame, each under its slot. */
    static byte[] snapshot(int[] slots, byte[][] states, int count) {
        byte[] out = new byte[HEADER_BYTES + count * STATE_BYTES];
        out[0] = SNAPSHOT;
        out[1] = (byte) count;
        for (int i = 0; i < count; i++) {
            int at = HEADER_BYTES + i * STATE_BYTES;
            System.arraycopy(states[i], 0, out, at, STATE_BYTES);
            out[at] = (byte) slots[i];
        }
        return out;
    }
}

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

package com.kira.speed.race;

import org.junit.jupiter.api.Test;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FramesTest {
    /** The same bytes are written by the client: see `frames.test.ts`. */
    static final String SAMPLE = "0103ce0000401c460000c03f000020410000c8c2000020c1000020420000003f0000a03f";

    static byte[] state(double raceMs, double x, double y, double z, double vx, double vz, double progress) {
        ByteBuffer b = ByteBuffer.allocate(Frames.STATE_BYTES).order(ByteOrder.LITTLE_ENDIAN);
        b.put((byte) 1).put((byte) 0).put((byte) 0).put((byte) 0);
        b.putFloat((float) raceMs).putFloat((float) x).putFloat((float) y).putFloat((float) z);
        b.putFloat((float) vx).putFloat((float) vz).putFloat(0).putFloat((float) progress);
        return b.array();
    }

    @Test
    void readsWhatTheClientWrites() {
        byte[] frame = HexFormat.of().parseHex(SAMPLE);
        assertTrue(Frames.plausible(frame));
        assertEquals(1.25f, Frames.progress(frame));
    }

    @Test
    void dropsFramesOfAWrongSizeOrKind() {
        assertFalse(Frames.plausible(new byte[0]));
        assertFalse(Frames.plausible(new byte[35]));
        assertFalse(Frames.plausible(new byte[37]));
        byte[] other = state(0, 0, 0, 0, 0, 0, 0);
        other[0] = 2;
        assertFalse(Frames.plausible(other));
    }

    @Test
    void dropsNumbersThatWouldBreakOtherPlayersScreens() {
        assertTrue(Frames.plausible(state(1000, 100, 5, -100, 40, 10, 0.5)));
        for (double bad : new double[]{Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY, 1e9}) {
            assertFalse(Frames.plausible(state(bad == 1e9 ? Double.NaN : bad, 0, 0, 0, 0, 0, 0)), "time " + bad);
            assertFalse(Frames.plausible(state(0, bad, 0, 0, 0, 0, 0)), "x " + bad);
            assertFalse(Frames.plausible(state(0, 0, bad, 0, 0, 0, 0)), "y " + bad);
            assertFalse(Frames.plausible(state(0, 0, 0, bad, 0, 0, 0)), "z " + bad);
            assertFalse(Frames.plausible(state(0, 0, 0, 0, bad, 0, 0)), "vx " + bad);
            assertFalse(Frames.plausible(state(0, 0, 0, 0, 0, bad, 0)), "vz " + bad);
            assertFalse(Frames.plausible(state(0, 0, 0, 0, 0, 0, bad)), "progress " + bad);
        }
        assertFalse(Frames.plausible(state(0, 0, 0, 0, 120, 120, 0)), "faster than 150 m/s");
    }

    @Test
    void snapshotCarriesEveryCarUnderItsSlot() {
        byte[] a = state(1000, 1, 2, 3, 4, 5, 0.25);
        byte[] b = state(1010, 9, 8, 7, 6, 5, 0.5);
        byte[] snapshot = Frames.snapshot(new int[]{3, 5}, new byte[][]{a, b}, 2);
        assertEquals(4 + 2 * 36, snapshot.length);
        assertEquals(2, snapshot[0]);
        assertEquals(2, snapshot[1]);
        assertEquals(3, snapshot[4]);
        assertEquals(5, snapshot[40]);
        byte[] back = java.util.Arrays.copyOfRange(snapshot, 40, 76);
        back[0] = 1;
        assertArrayEquals(b, back);
        assertEquals(1, a[0], "the player's own copy is untouched");
    }
}

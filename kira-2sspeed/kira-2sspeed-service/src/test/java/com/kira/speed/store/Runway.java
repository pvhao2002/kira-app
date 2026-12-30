package com.kira.speed.store;

import com.kira.speed.race.Streets;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Base64;
import java.util.List;

/** Makes runs for tests: straight ahead at a steady speed. */
public final class Runway {
    private Runway() {
    }

    public static Run run(String name, int map, int ms) {
        int laps = Streets.ALL.get(map).laps();
        return new Run(map, laps, ms, name, List.of(5, 0, 0, 0, 0, 0, 1), 1332, path(ms, laps * Streets.ALL.get(map).metres() * 1.0 / ms));
    }

    /** Sideways all the way, half a right angle, for so many points. */
    public static Run drift(String name, int map, int ms, int points) {
        Run run = run(name, map, ms);
        byte[] path = Base64.getDecoder().decode(run.path());
        ByteBuffer b = ByteBuffer.wrap(path).order(ByteOrder.LITTLE_ENDIAN);
        for (int at = 12; at < path.length; at += 10) b.putShort(at + 6, (short) (Math.PI / 4 * 10_000)).put(at + 8, (byte) 1);
        return new Run(map, run.laps(), ms, name, run.look(), run.road(), Base64.getEncoder().encodeToString(path), points);
    }

    /** Given up after so many milliseconds at 40 m/s, with so many points for squeezing past others. */
    public static Run rush(String name, int map, int ms, int points) {
        return new Run(map, Streets.ALL.get(map).laps(), ms, name, List.of(5, 0, 0, 0, 0, 0, 1), 1332, path(ms, 0.04), points);
    }

    /** {@code pace}: metres in a millisecond. */
    static String path(int ms, double pace) {
        int n = ms / 100 + 20;
        ByteBuffer b = ByteBuffer.allocate(12 + n * 10).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(0).putInt(0).putInt(0);
        for (int i = 0; i < n; i++) b.putShort((short) (i == 0 ? 0 : Math.ceil(pace * 10_000))).putShort((short) 0).putShort((short) 0).putShort((short) 0).put((byte) 0).put((byte) 0);
        return Base64.getEncoder().encodeToString(b.array());
    }
}

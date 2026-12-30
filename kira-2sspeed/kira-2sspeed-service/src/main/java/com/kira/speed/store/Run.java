package com.kira.speed.store;

import com.kira.speed.race.Names;
import com.kira.speed.race.Player;
import com.kira.speed.race.Streets;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Base64;
import java.util.List;

/**
 * One finished race of one vehicle, for others to race against.
 *
 * @param road length of the road when it was driven: it may be rebuilt later
 * @param path where the vehicle was every tenth of a second; the layout is in {@code docs/protocol.md}
 */
public record Run(int map, int laps, int ms, String name, List<Integer> look, int road, String path) {
    static final int MAX_LAPS = 5;
    private static final int ORIGIN = 12;
    private static final int PLACE = 10;
    private static final int MAX_PLACES = 6000;
    private static final int LAP_MS = 15_000;
    /** The recording goes on for a moment after the finish. */
    private static final int AFTER_MS = 6_000;
    /** Metres a vehicle never makes in a tenth of a second, not even when it is put back on the road. */
    private static final double LEAP = 40;
    /** Metres in a second that no race comes to on the whole. */
    private static final double PACE = 90;
    /** Share of the road that is left when every corner is cut. */
    private static final double SHORTEST = 0.8;

    /** With a name and look that everyone may see, or null for anything that did not come from a race. */
    public Run clean() {
        String known = Names.clean(name);
        if (known == null || path == null || !Streets.has(map) || laps < 1 || laps > MAX_LAPS || road <= 0) return null;
        Streets.Street street = Streets.ALL.get(map);
        if (street.oneWay() && laps != 1) return null;
        double way = driven();
        if (ms < LAP_MS * laps || way < SHORTEST * street.metres() * laps || way > PACE * ms / 1000) return null;
        int[] raw = look == null ? null : look.stream().mapToInt(i -> i == null ? -1 : i).toArray();
        return new Run(map, laps, ms, known, Player.cleanLook(raw), road, path);
    }

    /** Metres driven until the finish, or -1 when the path is broken or does not last as long as the race. */
    private double driven() {
        if (path.length() > (ORIGIN + MAX_PLACES * PLACE) / 3 * 4 + 4) return -1;
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(path);
        } catch (IllegalArgumentException e) {
            return -1;
        }
        int places = (bytes.length - ORIGIN) / PLACE;
        if (places < 1 || bytes.length != ORIGIN + places * PLACE) return -1;
        if (places * 100L < ms - 100L || places * 100L > ms + (long) AFTER_MS) return -1;
        ByteBuffer b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        double sum = 0;
        for (int i = 1; i < places && i * 100L <= ms; i++) {
            int at = ORIGIN + i * PLACE;
            double step = Math.hypot(b.getShort(at), b.getShort(at + 4)) / 100;
            if (step > LEAP) return -1;
            sum += step;
        }
        return sum;
    }
}

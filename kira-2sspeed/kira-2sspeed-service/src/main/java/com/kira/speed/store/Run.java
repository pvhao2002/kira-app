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
 * @param points drift points, 0 for a race against the clock
 * @param path where the vehicle was every tenth of a second; the layout is in {@code docs/protocol.md}
 */
public record Run(int map, int laps, int ms, String name, List<Integer> look, int road, String path, int points) {
    static final int MAX_LAPS = 5;
    private static final int ORIGIN = 12;
    private static final int PLACE = 10;
    private static final int MAX_PLACES = 6000;
    /** The flag in a place. */
    private static final int DRIFTING = 1;
    private static final int LAP_MS = 15_000;
    /** The recording goes on for a moment after the finish. */
    private static final int AFTER_MS = 6_000;
    /** Metres a vehicle never makes in a tenth of a second, not even when it is put back on the road. */
    private static final double LEAP = 40;
    /** Metres in a second that no race comes to on the whole. */
    private static final double PACE = 90;
    /** Share of the road that is left when every corner is cut. */
    private static final double SHORTEST = 0.8;

    /** The rules of {@code src/sim/score.ts}: for every metre that goes entirely sideways, in the longest chain. */
    private static final int BEST_METRE = 10 * 5;
    /** Radians: between two places the vehicle has turned a little. */
    private static final double BLUR = 0.15;
    private static final int FEW = 200;
    /** The rules of {@code src/sim/rush.ts}: for getting there, and for a metre between others, more than anybody ever makes. */
    private static final int BONUS = 500;
    private static final int RUSH_METRE = 40;

    public Run(int map, int laps, int ms, String name, List<Integer> look, int road, String path) {
        this(map, laps, ms, name, look, road, path, 0);
    }

    /** With a name and look that everyone may see, or null for anything that did not come from a race. */
    public Run clean() {
        return clean(false);
    }

    /** The same for a run through the rush hour: it may end anywhere, and its points come from squeezing past others. */
    public Run rushed() {
        return clean(true);
    }

    private Run clean(boolean rush) {
        String known = Names.clean(name);
        if (known == null || path == null || !Streets.has(map) || laps < 1 || laps > MAX_LAPS || road <= 0) return null;
        Streets.Street street = Streets.ALL.get(map);
        if (street.oneWay() && laps != 1) return null;
        Way way = way();
        if (way == null || points < 0 || way.metres > PACE * ms / 1000) return null;
        if (points > (rush ? BONUS + way.metres * RUSH_METRE : points == 0 ? 0 : way.points)) return null;
        if (!rush && (ms < LAP_MS * laps || way.metres < SHORTEST * street.metres() * laps)) return null;
        int[] raw = look == null ? null : look.stream().mapToInt(i -> i == null ? -1 : i).toArray();
        return new Run(map, laps, ms, known, Player.cleanLook(raw), road, path, points);
    }

    /** Metres driven until the finish, and the most drift points there can be for them. */
    private record Way(double metres, double points) {
    }

    /** Null when the path is broken or does not last as long as the race. */
    private Way way() {
        if (path.length() > (ORIGIN + MAX_PLACES * PLACE) / 3 * 4 + 4) return null;
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(path);
        } catch (IllegalArgumentException e) {
            return null;
        }
        int places = (bytes.length - ORIGIN) / PLACE;
        if (places < 1 || bytes.length != ORIGIN + places * PLACE) return null;
        if (places * 100L < ms - 100L || places * 100L > ms + (long) AFTER_MS) return null;
        ByteBuffer b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        double sum = 0;
        double most = FEW;
        for (int i = 1; i < places && i * 100L <= ms; i++) {
            int at = ORIGIN + i * PLACE;
            double step = Math.hypot(b.getShort(at), b.getShort(at + 4)) / 100;
            if (step > LEAP) return null;
            sum += step;
            if (((b.get(at + 8) | b.get(at + 8 - PLACE)) & DRIFTING) == 0) continue;
            double slip = Math.abs(Math.IEEEremainder(b.getShort(at + 6) / 1e4 - Math.atan2(b.getShort(at), b.getShort(at + 4)), 2 * Math.PI));
            most += step * BEST_METRE * Math.sin(Math.min(Math.PI / 2, slip + BLUR));
        }
        return new Way(sum, most);
    }
}

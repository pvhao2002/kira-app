package com.kira.speed.race;

import java.util.Arrays;
import java.util.List;

/** One connection. What belongs to a room lives in its {@link Seat}, which outlasts a dropped connection. */
public final class Player {
    static final List<Integer> FREE_LOOK = List.of(0, 0, 0, 0, 0, 0, 0);

    final Outbound out;
    /** Null until a usable name has arrived. */
    String name;
    List<Integer> look = FREE_LOOK;
    Seat seat;
    /** Null while neither driving anybody nor being driven. */
    Dispatch.Rider rider;
    long saidAt = Long.MIN_VALUE / 2;

    Player(Outbound out) {
        this.out = out;
    }

    String name() {
        return name;
    }

    double progress() {
        return seat == null ? 0 : seat.progress;
    }

    /** Seven catalog indexes, or the free look when they make no sense. */
    public static List<Integer> cleanLook(int[] raw) {
        if (raw == null || raw.length != FREE_LOOK.size()) return FREE_LOOK;
        for (int index : raw) if (index < 0 || index > 63) return FREE_LOOK;
        return Arrays.stream(raw).boxed().toList();
    }
}

package com.kira.speed.race;

import java.util.List;

/** A place in a room. */
final class Seat {
    final Room room;
    final int slot;
    /** Proves that a returning connection is the one that left. */
    final String key;
    final String name;
    /** Order of arrival; the earliest present player is the host. */
    final long order;
    List<Integer> look;
    /** Null while the connection is gone. */
    Player player;
    long awaySince;
    long lastAction;
    boolean ready;
    long lastEmote = Long.MIN_VALUE / 2;
    long lastUse = Long.MIN_VALUE / 2;
    /** Talks with the others who do; ends with the connection. */
    boolean voice;
    /** What may still be passed on for this one; refilled with time. */
    double signals = Room.SIGNALS;
    long signalsAt;

    /** One of two; it only matters in a race of teams. */
    int team;

    /** Of the cup that is on, and what the last race of it was worth. */
    int points;
    int won;

    // --- the current race ---
    boolean racing;
    boolean loaded;
    double progress;
    Integer finishMs;
    /** Race time at which they were taken out of a race with marks. */
    Integer outMs;
    /** Race time since which they catch the others, 0 for the first one; and how many they have caught. */
    Integer hunting;
    int catches;
    /** Who has caught them. */
    int caughtBy;
    /** Newest state, and whether it still has to go out. */
    byte[] state;
    boolean fresh;
    /** Laps this car may still advance right now; refilled with time. */
    double budget;
    long budgetAt;
    /** Race time at which the connection was lost; a finish may lie that far back. */
    long gapFrom;

    Seat(Room room, int slot, String key, long order, Player player) {
        this.room = room;
        this.slot = slot;
        this.key = key;
        this.order = order;
        this.name = player.name;
        this.look = player.look;
        this.player = player;
    }

    boolean present() {
        return player != null;
    }

    void send(Object message) {
        if (player != null) player.out.send(message);
    }
}

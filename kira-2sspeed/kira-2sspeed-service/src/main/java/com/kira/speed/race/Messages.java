package com.kira.speed.race;

import java.util.List;

/** What the server says, field by field as in {@code docs/protocol.md}. {@code t} names the type on the wire. */
public final class Messages {
    private Messages() {
    }

    public record Joined(String t, String room, int slot, String key) {
        Joined(String room, int slot, String key) {
            this("joined", room, slot, key);
        }
    }

    public record SeatView(int slot, String name, List<Integer> look, boolean ready, boolean racing, boolean away) {
    }

    public record RoomView(String t, String code, boolean open, int map, int laps, String phase, int host,
                           List<SeatView> seats) {
        RoomView(String code, boolean open, int map, int laps, String phase, int host, List<SeatView> seats) {
            this("room", code, open, map, laps, phase, host, seats);
        }
    }

    public record Load(String t, int race, int map, int laps, List<Integer> grid) {
        Load(int race, int map, int laps, List<Integer> grid) {
            this("load", race, map, laps, grid);
        }
    }

    public record Go(String t, int race, long startAt) {
        Go(int race, long startAt) {
            this("go", race, startAt);
        }
    }

    public record Fin(String t, int race, int slot, int ms, long closeAt) {
        Fin(int race, int slot, int ms, long closeAt) {
            this("fin", race, slot, ms, closeAt);
        }
    }

    public record Row(int slot, String name, Integer ms, double progress) {
    }

    public record Result(String t, int race, int map, int laps, List<Row> rows) {
        Result(int race, int map, int laps, List<Row> rows) {
            this("result", race, map, laps, rows);
        }
    }

    /** A face somebody shows to the others. */
    public record Emote(String t, int slot, int n) {
        Emote(int slot, int n) {
            this("emote", slot, n);
        }
    }

    public record Left(String t, String reason) {
        Left(String reason) {
            this("left", reason);
        }
    }

    public record Err(String t, String code) {
        Err(String code) {
            this("err", code);
        }
    }

    public record Pong(String t, double c, long s) {
        public Pong(double c, long s) {
            this("pong", c, s);
        }
    }
}

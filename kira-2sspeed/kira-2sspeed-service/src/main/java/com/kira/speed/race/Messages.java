package com.kira.speed.race;

import com.fasterxml.jackson.annotation.JsonInclude;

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

    public record SeatView(int slot, String name, List<Integer> look, boolean ready, boolean racing, boolean away, int points, boolean voice,
                           int team) {
    }

    /** {@code cup}: how many races it goes over, 1 for a single one; {@code leg}: how many of them are done. */
    public record RoomView(String t, String code, boolean open, int map, int laps, String mode, boolean rain, int cup, int leg,
                           String phase, int host, List<SeatView> seats) {
        RoomView(String code, boolean open, int map, int laps, String mode, boolean rain, int cup, int leg, String phase, int host,
                 List<SeatView> seats) {
            this("room", code, open, map, laps, mode, rain, cup, leg, phase, host, seats);
        }
    }

    /** {@code it}: who catches the others, -1 where nobody does. */
    public record Load(String t, int race, int map, int laps, String mode, boolean rain, List<Integer> grid, int it) {
        Load(int race, int map, int laps, String mode, boolean rain, List<Integer> grid, int it) {
            this("load", race, map, laps, mode, rain, grid, it);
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

    /** Somebody was the last one at a mark, or has left a race with marks. */
    public record Out(String t, int race, int slot, int ms) {
        Out(int race, int slot, int ms) {
            this("out", race, slot, ms);
        }
    }

    /** {@code by} has caught somebody, who catches too from now on. */
    public record Caught(String t, int race, int slot, int by, int ms) {
        Caught(int race, int slot, int by, int ms) {
            this("caught", race, slot, by, ms);
        }
    }

    /** Somebody else uses item {@code item} at that place of the road, against {@code to} or nobody (-1). */
    public record Use(String t, int race, int slot, int item, int to, double s, double d) {
        Use(int race, int slot, int item, int to, double s, double d) {
            this("use", race, slot, item, to, s, d);
        }
    }

    /** {@code caught}: the race time at which they were, 0 for whoever began with it, null for free. */
    public record Row(int slot, String name, Integer ms, double progress, boolean out, Integer caught, int catches) {
    }

    /** All points of somebody so far, and those of the race that is over just now. */
    public record Score(int slot, String name, int points, int won) {
    }

    /** Where a cup stands after {@code leg} of {@code legs} races, the best first. */
    public record Cup(int leg, int legs, List<Score> table) {
    }

    /** {@code cup} is null after a single race. */
    public record Result(String t, int race, int map, int laps, List<Row> rows, Cup cup) {
        Result(int race, int map, int laps, List<Row> rows, Cup cup) {
            this("result", race, map, laps, rows, cup);
        }
    }

    /** A face somebody shows to the others. */
    public record Emote(String t, int slot, int n) {
        Emote(int slot, int n) {
            this("emote", slot, n);
        }
    }

    /** Helps browsers to find each other, {@code RTCIceServer} in the browser. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Server(List<String> urls, String username, String credential) {
    }

    /** To somebody who wants to talk. */
    public record Ice(String t, List<Server> servers) {
        Ice(List<Server> servers) {
            this("ice", servers);
        }
    }

    /** From the browser of another one who talks, for that of this one: {@code kind} is offer or answer. */
    public record Signal(String t, int from, String kind, String sdp) {
        Signal(int from, String kind, String sdp) {
            this("signal", from, kind, sdp);
        }
    }

    /** A passenger wants to be driven: from one place of the street to another. */
    public record RideOffer(String t, int id, String name, List<Integer> look, int from, int to) {
        RideOffer(int id, String name, List<Integer> look, int from, int to) {
            this("ride-offer", id, name, look, from, to);
        }
    }

    /** That offer does not stand any more. */
    public record RideGone(String t, int id) {
        RideGone(int id) {
            this("ride-gone", id);
        }
    }

    /** To a passenger: a driver is thinking about it. */
    public record RideAsk(String t) {
        RideAsk() {
            this("ride-ask");
        }
    }

    /** The two have found each other; this is the other one. Their clock starts at {@code startAt}. */
    public record RideGo(String t, String name, List<Integer> look, long startAt) {
        RideGo(String name, List<Integer> look, long startAt) {
            this("ride-go", name, look, startAt);
        }
    }

    public record RideStep(String t, int n) {
        RideStep(int n) {
            this("ride-step", n);
        }
    }

    public record RideSay(String t, int n) {
        RideSay(int n) {
            this("ride-say", n);
        }
    }

    public record RideRate(String t, int stars) {
        RideRate(int stars) {
            this("ride-rate", stars);
        }
    }

    /** The other one has left. */
    public record RideEnd(String t) {
        RideEnd() {
            this("ride-end");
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

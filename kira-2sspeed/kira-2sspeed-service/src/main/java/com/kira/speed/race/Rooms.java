package com.kira.speed.race;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.LongSupplier;
import java.util.random.RandomGenerator;

/**
 * All rooms, and everything a player can ask for. Not thread-safe on purpose: the game loop is the only caller, which
 * is what lets rooms work without a single lock.
 * ponytail: rooms live in this process, so there can be one instance only. Route players by room code if it ever has
 * to scale out.
 */
public final class Rooms {
    static final int MAPS = Streets.ALL.size();
    /** Instead of a map: one of them is drawn when the race loads. */
    static final int RANDOM = -1;
    static final String RACE = "race";
    static final int SEATS = 8;
    static final int MAX_ROOMS = 200;
    static final long GO_LEAD = 4_500;
    private static final int MAX_LAPS = 5;
    /** The ways to play that {@code src/sim/modes.ts} has for rooms. */
    private static final Set<String> MODES = Set.of("race", "knock", "items", "team", "hunt");
    /** Races of a cup; a single one is none. {@code src/sim/cup.ts} has the same. */
    private static final Set<Integer> CUPS = Set.of(1, 3, 4, 5);
    /** No I, O, 0 or 1: codes are read out loud. */
    private static final String LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final LongSupplier clock;
    private final RandomGenerator random;
    private final Map<String, Room> rooms = new HashMap<>();
    private final Dispatch rides;

    /** Production passes a secure generator: it also makes the keys that protect seats. */
    public Rooms(LongSupplier clock, RandomGenerator random) {
        this.clock = clock;
        this.random = random;
        rides = new Dispatch(this, clock);
    }

    public Dispatch rides() {
        return rides;
    }

    static boolean validRace(int map, int laps, String mode, int cup) {
        return (map == RANDOM || Streets.has(map)) && laps >= 1 && laps <= MAX_LAPS && MODES.contains(mode) && CUPS.contains(cup);
    }

    /** What a race on a map comes to when {@code laps} were asked for. The client has the same rule: {@code lapsOn}. */
    static int laps(int map, int laps, boolean drawn) {
        if (!Streets.has(map)) return laps;
        Streets.Street street = Streets.ALL.get(map);
        return street.oneWay() || drawn && street.loop() ? 1 : laps;
    }

    public int size() {
        return rooms.size();
    }

    public Player connect(Outbound out) {
        return new Player(out);
    }

    public void hello(Player p, String name, int[] look) {
        String clean = Names.clean(name);
        if (clean == null) {
            p.out.send(new Messages.Err("name"));
            return;
        }
        p.name = clean;
        look(p, look);
    }

    public void look(Player p, int[] look) {
        p.look = Player.cleanLook(look);
        if (p.seat != null) p.seat.room.look(p.seat, p.look);
    }

    public void quick(Player p) {
        if (p.name == null) return;
        Room room = rooms.values().stream()
                .filter(r -> r.open && r.waiting() && r.taken() < SEATS && (p.seat == null || p.seat.room != r))
                .max(Comparator.comparingInt(Room::taken))
                .orElse(null);
        if (room != null) sit(p, room);
        else open(p, true, RANDOM, 2, RACE, false, 1);
    }

    /** {@code mode} is null from pages that do not know about it yet. */
    public void create(Player p, int map, int laps, String mode, boolean rain, int cup) {
        String way = mode == null ? RACE : mode;
        if (p.name != null && validRace(map, laps, way, cup)) open(p, false, map, laps, way, rain, cup);
    }

    private void open(Player p, boolean open, int map, int laps, String mode, boolean rain, int cup) {
        leave(p);
        if (rooms.size() >= MAX_ROOMS) {
            p.out.send(new Messages.Err("crowded"));
            return;
        }
        String code;
        do code = text(5); while (rooms.containsKey(code));
        Room room = new Room(code, open, map, laps, mode, rain, cup, random);
        rooms.put(code, room);
        sit(p, room);
    }

    private String text(int length) {
        var sb = new StringBuilder(length);
        for (int i = 0; i < length; i++) sb.append(LETTERS.charAt(random.nextInt(LETTERS.length())));
        return sb.toString();
    }

    private void sit(Player p, Room room) {
        leave(p);
        rides.off(p);
        room.sit(p, text(24), clock.getAsLong());
    }

    private Room find(String code) {
        return code == null ? null : rooms.get(code.strip().toUpperCase(Locale.ROOT));
    }

    public void join(Player p, String code) {
        if (p.name == null) return;
        Room room = find(code);
        if (room == null) p.out.send(new Messages.Err("not-found"));
        else if (p.seat != null && p.seat.room == room) return;
        else if (room.taken() >= SEATS) p.out.send(new Messages.Err("full"));
        else sit(p, room);
    }

    public void back(Player p, String code, String key) {
        Room room = find(code);
        Seat seat = room == null ? null : room.byKey(key);
        if (seat == null) {
            p.out.send(new Messages.Err("gone"));
            return;
        }
        if (seat.player == p) return;
        leave(p);
        room.comeBack(seat, p, clock.getAsLong());
    }

    public void leave(Player p) {
        if (p.seat == null) return;
        Room room = p.seat.room;
        room.leave(p.seat, "left", clock.getAsLong());
        if (room.taken() == 0) rooms.remove(room.code);
    }

    public void disconnect(Player p) {
        rides.off(p);
        if (p.seat == null) return;
        Seat seat = p.seat;
        p.seat = null;
        seat.room.drop(seat, clock.getAsLong());
    }

    public void choose(Player p, int map, int laps, String mode, boolean rain, int cup) {
        if (p.seat != null) p.seat.room.choose(p.seat, map, laps, mode == null ? RACE : mode, rain, cup, clock.getAsLong());
    }

    public void ready(Player p, boolean on) {
        if (p.seat != null) p.seat.room.ready(p.seat, on, clock.getAsLong());
    }

    public void team(Player p, int team) {
        if (p.seat != null) p.seat.room.team(p.seat, team, clock.getAsLong());
    }

    public void emote(Player p, int n) {
        if (p.seat != null) p.seat.room.emote(p.seat, n, clock.getAsLong());
    }

    /** {@code servers}: where their browser finds the way to the others. */
    public void voice(Player p, boolean on, List<Messages.Server> servers) {
        if (p.seat != null) p.seat.room.voice(p.seat, on, servers);
    }

    public void signal(Player p, int to, String kind, String sdp) {
        if (p.seat != null) p.seat.room.signal(p.seat, to, kind, sdp, clock.getAsLong());
    }

    public void start(Player p) {
        if (p.seat != null) p.seat.room.start(p.seat, clock.getAsLong());
    }

    public void loaded(Player p, int race) {
        if (p.seat != null) p.seat.room.loaded(p.seat, race, clock.getAsLong());
    }

    public void state(Player p, byte[] frame) {
        if (p.seat != null) p.seat.room.state(p.seat, frame, clock.getAsLong());
        else rides.state(p, frame);
    }

    public void finish(Player p, int race, int ms) {
        if (p.seat != null) p.seat.room.finish(p.seat, race, ms, clock.getAsLong());
    }

    public void use(Player p, int race, int item, int to, double s, double d) {
        if (p.seat != null) p.seat.room.use(p.seat, race, item, to, s, d, clock.getAsLong());
    }

    public void ping(Player p, double c) {
        p.out.send(new Messages.Pong(c, clock.getAsLong()));
    }

    /** The heartbeat of every race, 20 times a second. */
    public void tick() {
        long now = clock.getAsLong();
        rides.tick();
        for (Room room : List.copyOf(rooms.values())) {
            room.tick(now);
            if (room.taken() == 0) rooms.remove(room.code);
        }
    }
}

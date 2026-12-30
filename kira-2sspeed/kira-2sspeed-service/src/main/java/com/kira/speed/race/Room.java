package com.kira.speed.race;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.random.RandomGenerator;
import java.util.stream.Stream;

/** One room: a lobby that turns into a race and back. Runs on the game loop only, so nothing here is synchronized. */
final class Room {
    enum Phase {LOBBY, LOADING, RACING}

    /** Players dance for five seconds while the street loads; the rest is for slow lines and slow phones. */
    static final long LOAD_LIMIT = 25_000;
    private static final long CLOSE_AFTER = 30_000;
    /** A race is over at some time even if nobody ever comes home, but not for those who take their time on a long loop. */
    private static final long RACE_LIMIT = 10 * 60_000;
    private static final long LAP_LIMIT = 4 * 60_000;
    /** Without a connection: out of the race, then out of the room. */
    private static final long RACE_AWAY = 15_000;
    private static final long SEAT_AWAY = 120_000;
    /** Without doing anything: in an open room where others wait, and anywhere else. */
    private static final long IDLE_OPEN = 3 * 60_000;
    private static final long IDLE = 30 * 60_000;
    /** Length of the list in {@code src/emotes.ts}. */
    private static final int EMOTES = 8;
    private static final long EMOTE_PAUSE = 1_000;
    /** Length of the list in {@code src/sim/items.ts}. Between two rows of boxes there are seconds. */
    private static final int ITEMS = 6;
    private static final long USE_PAUSE = 500;
    /** Metres; no road is that long, and none that wide. */
    private static final double LONGEST = 100_000;
    private static final double WIDEST = 50;
    /** No lap on any map can be driven faster. */
    private static final double MIN_LAP = 15_000;
    private static final long CLOCK_SLACK = 3_000;

    final String code;
    final boolean open;
    private final RandomGenerator random;
    private final Seat[] seats = new Seat[Rooms.SEATS];
    private final int[] freshSlots = new int[Rooms.SEATS];
    private final byte[][] freshStates = new byte[Rooms.SEATS][];

    /** The host's choice, {@link Rooms#RANDOM} when it is left to chance. */
    int map;
    int laps;
    /** How it is played, one of {@link Rooms#MODES}, and in what weather. */
    String mode;
    boolean rain;
    Phase phase = Phase.LOBBY;
    private long arrivals;

    // --- the current race ---
    private int race;
    /** The map it runs on, and how many laps of it. */
    private int drawn = Rooms.RANDOM;
    private int distance;
    private List<Integer> grid = List.of();
    /** Everyone who started, including those who left since. */
    private List<Seat> field = List.of();
    private long loadUntil;
    private long startAt;
    private long closeAt;
    private boolean finished;

    Room(String code, boolean open, int map, int laps, String mode, boolean rain, RandomGenerator random) {
        this.code = code;
        this.open = open;
        this.map = map;
        this.laps = Rooms.laps(map, laps, false);
        this.mode = mode;
        this.rain = rain;
        this.random = random;
    }

    private Stream<Seat> all() {
        return Stream.of(seats).filter(Objects::nonNull);
    }

    private Stream<Seat> present() {
        return all().filter(Seat::present);
    }

    int taken() {
        return (int) all().count();
    }

    boolean waiting() {
        return phase == Phase.LOBBY && present().findAny().isPresent();
    }

    private Seat host() {
        Comparator<Seat> first = Comparator.comparingLong(s -> s.order);
        return present().min(first).or(() -> all().min(first)).orElse(null);
    }

    // --- coming and going --------------------------------------------------------------------------------------------

    void sit(Player p, String key, long now) {
        int slot = 0;
        while (seats[slot] != null) slot++;
        Seat seat = new Seat(this, slot, key, arrivals++, p);
        seat.lastAction = now;
        seats[slot] = seat;
        p.seat = seat;
        p.out.send(new Messages.Joined(code, slot, key));
        announce();
    }

    void leave(Seat seat, String reason, long now) {
        seat.send(new Messages.Left(reason));
        if (seat.player != null) seat.player.seat = null;
        seat.player = null;
        seat.racing = false;
        seats[seat.slot] = null;
        announce();
        moveOn(now);
    }

    void drop(Seat seat, long now) {
        seat.player = null;
        seat.awaySince = now;
        seat.ready = false;
        seat.gapFrom = Math.min(seat.gapFrom, now - startAt);
        announce();
        moveOn(now);
    }

    Seat byKey(String key) {
        return all().filter(s -> s.key.equals(key)).findAny().orElse(null);
    }

    void comeBack(Seat seat, Player p, long now) {
        if (seat.player != null) {
            seat.player.seat = null;
            seat.player.out.close("replaced");
        }
        seat.player = p;
        seat.lastAction = now;
        p.seat = seat;
        p.out.send(new Messages.Joined(code, seat.slot, seat.key));
        announce();
        if (!seat.racing) return;
        if (phase == Phase.LOADING) p.out.send(new Messages.Load(race, drawn, distance, mode, rain, grid));
        if (phase != Phase.RACING) return;
        p.out.send(new Messages.Go(race, startAt));
        for (Seat s : field) if (s.outMs != null) p.out.send(new Messages.Out(race, s.slot, s.outMs));
    }

    // --- lobby -------------------------------------------------------------------------------------------------------

    void look(Seat seat, List<Integer> look) {
        if (seat.racing) return;
        seat.look = look;
        announce();
    }

    void choose(Seat seat, int map, int laps, String mode, boolean rain, long now) {
        if (phase != Phase.LOBBY || seat != host() || !Rooms.validRace(map, laps, mode)) return;
        seat.lastAction = now;
        this.map = map;
        this.laps = Rooms.laps(map, laps, false);
        this.mode = mode;
        this.rain = rain;
        announce();
    }

    void ready(Seat seat, boolean on, long now) {
        if (phase != Phase.LOBBY) return;
        seat.lastAction = now;
        seat.ready = on;
        announce();
    }

    void start(Seat seat, long now) {
        if (phase != Phase.LOBBY || seat != host()) return;
        seat.lastAction = now;
        if (present().count() < 2) seat.send(new Messages.Err("alone"));
        else load(now);
    }

    /** Shown at any time to everyone who is there, but not again right away. */
    void emote(Seat seat, int n, long now) {
        if (n < 0 || n >= EMOTES || now - seat.lastEmote < EMOTE_PAUSE) return;
        seat.lastEmote = now;
        present().filter(s -> s != seat).forEach(s -> s.send(new Messages.Emote(seat.slot, n)));
    }

    // --- race --------------------------------------------------------------------------------------------------------

    private void load(long now) {
        field = present().toList();
        for (Seat s : field) {
            s.racing = true;
            s.loaded = false;
            s.progress = 0;
            s.finishMs = null;
            s.outMs = null;
            s.state = null;
            s.fresh = false;
            s.gapFrom = Long.MAX_VALUE;
        }
        List<Integer> order = new ArrayList<>(field.stream().map(s -> s.slot).toList());
        Collections.shuffle(order, random);
        grid = List.copyOf(order);
        race++;
        drawn = map == Rooms.RANDOM ? draw() : map;
        distance = Rooms.laps(drawn, laps, map == Rooms.RANDOM);
        finished = false;
        phase = Phase.LOADING;
        loadUntil = now + LOAD_LIMIT;
        announce();
        field.forEach(s -> s.send(new Messages.Load(race, drawn, distance, mode, rain, grid)));
    }

    /** Any map but the one of the race before. */
    private int draw() {
        if (drawn == Rooms.RANDOM) return random.nextInt(Rooms.MAPS);
        int next = random.nextInt(Rooms.MAPS - 1);
        return next < drawn ? next : next + 1;
    }

    void loaded(Seat seat, int race, long now) {
        if (phase != Phase.LOADING || !seat.racing || race != this.race) return;
        seat.loaded = true;
        moveOn(now);
    }

    private void go(long now) {
        phase = Phase.RACING;
        startAt = now + Rooms.GO_LEAD;
        closeAt = startAt + Math.max(RACE_LIMIT, distance * LAP_LIMIT);
        for (Seat s : field) {
            s.budget = 0.05;
            s.budgetAt = startAt;
        }
        announce();
        field.forEach(s -> s.send(new Messages.Go(race, startAt)));
    }

    void state(Seat seat, byte[] frame, long now) {
        if (phase != Phase.RACING || !seat.racing || seat.outMs != null || now < startAt || !Frames.plausible(frame)) return;
        double progress = Frames.progress(frame);
        // Refilled while nothing arrives, so the burst after a lag passes and a teleport does not.
        seat.budget = Math.min(1, seat.budget + (now - seat.budgetAt) / MIN_LAP);
        seat.budgetAt = now;
        double advance = progress - seat.progress;
        if (advance > seat.budget) return;
        seat.budget -= Math.max(0, advance);
        seat.progress = progress;
        seat.state = frame;
        seat.fresh = true;
        cut(now);
    }

    /**
     * Takes the last one out as soon as all the others have passed the next mark; the last two race for the finish. The
     * marks lie evenly along the way, {@code src/sim/knockout.ts} has the same. Whoever leaves takes a mark with them.
     */
    private void cut(long now) {
        if (!mode.equals("knock")) return;
        int in = 0;
        Seat last = null;
        double others = Double.MAX_VALUE;
        for (Seat s : field) {
            if (s.outMs == null && s.finishMs == null && !s.racing) takeOut(s, now);
            if (s.outMs != null) continue;
            in++;
            if (last == null || s.progress < last.progress) {
                if (last != null) others = last.progress;
                last = s;
            } else {
                others = Math.min(others, s.progress);
            }
        }
        if (in > 2 && others >= distance * (field.size() - in + 1.0) / (field.size() - 1)) takeOut(last, now);
    }

    private void takeOut(Seat seat, long now) {
        seat.outMs = (int) Math.max(0, now - startAt);
        seat.fresh = false;
        present().forEach(s -> s.send(new Messages.Out(race, seat.slot, seat.outMs)));
    }

    /** Everyone judges for themselves whether it hits them. */
    void use(Seat seat, int race, int item, int to, double s, double d, long now) {
        if (phase != Phase.RACING || race != this.race || !mode.equals("items") || !seat.racing || seat.finishMs != null) return;
        // Written so that NaN does not pass either.
        if (item < 0 || item >= ITEMS || !(Math.abs(s) <= LONGEST) || !(Math.abs(d) <= WIDEST)) return;
        if (now < startAt || now - seat.lastUse < USE_PAUSE) return;
        seat.lastUse = now;
        int target = to >= 0 && to < seats.length && to != seat.slot && seats[to] != null && seats[to].racing ? to : -1;
        var use = new Messages.Use(race, seat.slot, item, target, s, d);
        for (Seat other : field) if (other != seat && other.racing) other.send(use);
    }

    void finish(Seat seat, int race, int ms, long now) {
        if (phase != Phase.RACING || !seat.racing || seat.finishMs != null || seat.outMs != null || race != this.race) return;
        long clock = now - startAt;
        boolean onTime = ms <= clock + CLOCK_SLACK && ms >= Math.min(clock - CLOCK_SLACK, seat.gapFrom);
        if (!onTime || ms < distance * MIN_LAP || seat.progress < distance - 0.1) return;
        seat.finishMs = ms;
        if (!finished) {
            finished = true;
            closeAt = Math.min(closeAt, now + CLOSE_AFTER);
        }
        present().forEach(s -> s.send(new Messages.Fin(race, seat.slot, ms, closeAt)));
        moveOn(now);
    }

    private void end(long now) {
        List<Messages.Row> rows = field.stream()
                .sorted(Comparator.comparingInt((Seat s) -> s.finishMs == null ? Integer.MAX_VALUE : s.finishMs)
                        .thenComparing(s -> s.outMs == null ? Integer.MIN_VALUE : -s.outMs)
                        .thenComparing(s -> -s.progress))
                .map(s -> new Messages.Row(s.slot, s.name, s.finishMs, s.progress, s.outMs != null))
                .toList();
        present().forEach(s -> s.send(new Messages.Result(race, drawn, distance, rows)));
        phase = Phase.LOBBY;
        field = List.of();
        all().forEach(s -> {
            s.racing = false;
            s.ready = false;
            s.lastAction = now;
        });
        announce();
    }

    // --- time --------------------------------------------------------------------------------------------------------

    /** Takes the next step when nobody is left to wait for. */
    private void moveOn(long now) {
        switch (phase) {
            case LOBBY -> {
                // The host starts, nobody else: losing them must not send the others off.
            }
            case LOADING -> {
                List<Seat> waitedFor = field.stream().filter(s -> s.racing && s.present()).toList();
                if (!waitedFor.isEmpty() && waitedFor.stream().allMatch(s -> s.loaded)) go(now);
            }
            case RACING -> {
                cut(now);
                if (field.stream().allMatch(s -> !s.racing || s.finishMs != null || s.outMs != null)) end(now);
            }
        }
    }

    /** Every 50 ms. */
    void tick(long now) {
        for (Seat s : seats) {
            if (s == null) continue;
            if (!s.present()) {
                if (s.racing && now - s.awaySince >= RACE_AWAY) {
                    s.racing = false;
                    announce();
                    moveOn(now);
                }
                if (now - s.awaySince >= SEAT_AWAY) leave(s, "away", now);
            } else if (phase == Phase.LOBBY && !s.ready) {
                long limit = open && present().count() > 1 ? IDLE_OPEN : IDLE;
                if (now - s.lastAction >= limit) leave(s, "idle", now);
            }
        }
        if (phase == Phase.LOADING && now >= loadUntil) go(now);
        if (phase == Phase.RACING) {
            if (now >= closeAt) end(now);
            else spread();
        }
    }

    private void spread() {
        int count = 0;
        for (Seat s : field) {
            if (!s.fresh) continue;
            s.fresh = false;
            freshSlots[count] = s.slot;
            freshStates[count++] = s.state;
        }
        if (count == 0) return;
        byte[] frame = Frames.snapshot(freshSlots, freshStates, count);
        for (Seat s : field) if (s.racing && s.player != null) s.player.out.snapshot(frame);
    }

    private void announce() {
        Seat host = host();
        if (host == null) return;
        var view = new Messages.RoomView(code, open, map, laps, mode, rain, phase.name(), host.slot, all()
                .map(s -> new Messages.SeatView(s.slot, s.name, s.look, s.ready, s.racing, !s.present()))
                .toList());
        present().forEach(s -> s.send(view));
    }
}

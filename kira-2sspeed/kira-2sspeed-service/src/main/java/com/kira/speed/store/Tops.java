package com.kira.speed.store;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.speed.race.Streets;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongSupplier;
import java.util.function.ToIntFunction;
import java.util.regex.Pattern;

/** The best times, the most drift points and the most points in the rush hour of the week on every street, one row for each rider. The week begins on Monday, midnight in Vietnam. */
public final class Tops {
    static final ZoneId HOME = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final int ROWS = 100;
    private static final Pattern RIDER = Pattern.compile("[A-Za-z0-9_-]{16,40}");

    /**
     * @param rider a random number made by the player's browser; nobody else ever gets to see it
     * @param run   what others can race against, empty in the tables of points
     */
    public record Row(String rider, String name, List<Integer> look, int ms, String run, int points) {
    }

    /** @param week its Monday */
    public record Table(String week, List<Row> rows) {
    }

    /** By number of the map. */
    private record Saved(String week, Map<Integer, List<Row>> maps, Map<Integer, List<Row>> drifts, Map<Integer, List<Row>> rushes) {
        /** A file from before there were points has only the times. */
        Saved {
            if (drifts == null) drifts = new HashMap<>();
            if (rushes == null) rushes = new HashMap<>();
        }

        Saved(String week) {
            this(week, new HashMap<>(), null, null);
        }
    }

    private final Path file;
    private final ObjectMapper json;
    private final LongSupplier clock;
    private final Runs runs;
    private Saved saved;

    public Tops(Path dir, ObjectMapper json, LongSupplier clock, Runs runs) throws IOException {
        this.file = dir.resolve("top.json");
        this.json = json;
        this.clock = clock;
        this.runs = runs;
        if (Files.exists(file)) {
            try {
                saved = json.readValue(Files.readAllBytes(file), Saved.class);
            } catch (JsonProcessingException e) {
                // Broken: the week starts again. Better than a service that does not start at all.
            }
        }
        if (saved == null || saved.week == null || saved.maps == null) saved = new Saved(week());
    }

    static LocalDate today(LongSupplier clock) {
        return LocalDate.ofInstant(Instant.ofEpochMilli(clock.getAsLong()), HOME);
    }

    private String week() {
        return today(clock).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString();
    }

    private void turn() {
        String week = week();
        if (!week.equals(saved.week)) saved = new Saved(week);
    }

    public synchronized Table of(int map) {
        turn();
        return new Table(saved.week, List.copyOf(saved.maps.getOrDefault(map, List.of())));
    }

    public synchronized Table drifts(int map) {
        turn();
        return new Table(saved.week, List.copyOf(saved.drifts.getOrDefault(map, List.of())));
    }

    public synchronized Table rushes(int map) {
        turn();
        return new Table(saved.week, List.copyOf(saved.rushes.getOrDefault(map, List.of())));
    }

    /** The rider's place this week, first is 1, or 0 without one. The run has to be {@link Run#clean() clean}. */
    public synchronized int enter(String rider, Run run) throws IOException {
        turn();
        return place(saved.maps, Row::ms, rider, run, run.ms(), true);
    }

    /** The same by drift points. */
    public synchronized int drift(String rider, Run run) throws IOException {
        turn();
        return points(saved.drifts, rider, run);
    }

    /** And by the points of the rush hour. The run has to be {@link Run#rushed() clean}. */
    public synchronized int rush(String rider, Run run) throws IOException {
        turn();
        return points(saved.rushes, rider, run);
    }

    private int points(Map<Integer, List<Row>> maps, String rider, Run run) throws IOException {
        return run.points() == 0 ? 0 : place(maps, r -> -r.points(), rider, run, -run.points(), false);
    }

    /** {@code worth}: the smaller, the better. {@code keep}: others can race against it. */
    private int place(Map<Integer, List<Row>> maps, ToIntFunction<Row> worth, String rider, Run run, int own, boolean keep) throws IOException {
        if (rider == null || !RIDER.matcher(rider).matches() || run.laps() != Streets.ALL.get(run.map()).laps()) return 0;
        List<Row> rows = new ArrayList<>(maps.getOrDefault(run.map(), List.of()));
        for (int i = 0; i < rows.size(); i++) {
            if (!rows.get(i).rider.equals(rider)) continue;
            if (worth.applyAsInt(rows.get(i)) <= own) return i + 1;
            runs.forget(rows.remove(i).run);
            break;
        }
        int at = 0;
        while (at < rows.size() && worth.applyAsInt(rows.get(at)) <= own) at++;
        if (at >= ROWS) return 0;
        rows.add(at, new Row(rider, run.name(), run.look(), run.ms(), keep ? runs.save(run) : "", run.points()));
        if (rows.size() > ROWS) runs.forget(rows.removeLast().run);
        maps.put(run.map(), rows);
        Runs.write(file, json.writeValueAsBytes(saved));
        return at + 1;
    }
}

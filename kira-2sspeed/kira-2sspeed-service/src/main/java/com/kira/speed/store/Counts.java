package com.kira.speed.store;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.TreeMap;
import java.util.function.LongSupplier;

/**
 * How many of a few things happened on each day, and nothing about who did them.
 * ponytail: the whole file is written every time, a line for each day. Collect for some seconds once that is felt.
 */
public final class Counts {
    /** Columns of the file: append, never reorder. */
    private static final List<String> THINGS = List.of("new", "visit", "back", "first", "race", "challenge", "accept", "clip");

    private final Path file;
    private final LongSupplier clock;
    private final TreeMap<LocalDate, long[]> days = new TreeMap<>();

    public Counts(Path dir, LongSupplier clock) throws IOException {
        this.file = dir.resolve("counts.csv");
        this.clock = clock;
        if (!Files.exists(file)) return;
        for (String line : Files.readAllLines(file)) {
            String[] cells = line.split(",");
            try {
                LocalDate day = LocalDate.parse(cells[0]);
                long[] row = new long[THINGS.size()];
                for (int i = 0; i < row.length && i + 1 < cells.length; i++) row[i] = Long.parseLong(cells[i + 1]);
                days.put(day, row);
            } catch (DateTimeParseException | NumberFormatException e) {
                // the heading, or a line somebody has spoiled
            }
        }
    }

    /** Things it does not know are ignored. */
    public synchronized void add(String thing) throws IOException {
        int column = THINGS.indexOf(thing);
        if (column < 0) return;
        days.computeIfAbsent(Tops.today(clock), day -> new long[THINGS.size()])[column]++;
        StringBuilder out = new StringBuilder("day,").append(String.join(",", THINGS)).append('\n');
        days.forEach((day, row) -> {
            out.append(day);
            for (long n : row) out.append(',').append(n);
            out.append('\n');
        });
        Runs.write(file, out.toString().getBytes(StandardCharsets.UTF_8));
    }
}

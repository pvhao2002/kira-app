package com.kira.speed.store;

import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Runs that others may race against, one file each. A file's time says when it was last opened.
 * ponytail: every save lists the folder. Fine for a few thousand files; keep a list in memory if there have to be more.
 */
public final class Runs {
    private static final Duration KEPT = Duration.ofDays(30);
    /** No I, O, 0 or 1, as in the codes of rooms. */
    private static final String LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Pattern ID = Pattern.compile("[A-HJ-NP-Z2-9]{8}");

    private final Path folder;
    private final ObjectMapper json;
    private final LongSupplier clock;
    private final int most;
    private final SecureRandom random = new SecureRandom();

    private record Kept(Path file, long at) {
    }

    public Runs(Path dir, ObjectMapper json, LongSupplier clock, int most) throws IOException {
        this.folder = Files.createDirectories(dir.resolve("runs"));
        this.json = json;
        this.clock = clock;
        this.most = most;
    }

    /** Returns the id under which it can be opened. The run has to be {@link Run#clean() clean}. */
    public synchronized String save(Run run) throws IOException {
        StringBuilder id = new StringBuilder();
        for (int i = 0; i < 8; i++) id.append(LETTERS.charAt(random.nextInt(LETTERS.length())));
        Path file = file(id.toString());
        write(file, json.writeValueAsBytes(run));
        touch(file);
        tidy();
        return id.toString();
    }

    /** Null when there is none, or none any more. */
    public Run open(String id) throws IOException {
        if (id == null || !ID.matcher(id).matches()) return null;
        Path file = file(id);
        try {
            Run run = json.readValue(Files.readAllBytes(file), Run.class);
            touch(file);
            return run;
        } catch (NoSuchFileException e) {
            return null;
        }
    }

    /** Like {@link #open}, but a look at it does not make it last longer. */
    public Run peek(String id) throws IOException {
        if (id == null || !ID.matcher(id).matches()) return null;
        try {
            return json.readValue(Files.readAllBytes(file(id)), Run.class);
        } catch (NoSuchFileException e) {
            return null;
        }
    }

    void forget(String id) throws IOException {
        if (ID.matcher(id).matches()) Files.deleteIfExists(file(id));
    }

    private Path file(String id) {
        return folder.resolve(id + ".json");
    }

    private void touch(Path file) throws IOException {
        Files.setLastModifiedTime(file, FileTime.fromMillis(clock.getAsLong()));
    }

    private void tidy() throws IOException {
        List<Kept> all = new ArrayList<>();
        try (Stream<Path> files = Files.list(folder)) {
            for (Path file : (Iterable<Path>) files::iterator) all.add(new Kept(file, Files.getLastModifiedTime(file).toMillis()));
        }
        all.sort(Comparator.comparingLong(Kept::at));
        long tooOld = clock.getAsLong() - KEPT.toMillis();
        int extra = all.size() - most;
        for (int i = 0; i < all.size() && (i < extra || all.get(i).at() < tooOld); i++) Files.deleteIfExists(all.get(i).file());
    }

    /** All or nothing, even when the machine stops in the middle of it. */
    static void write(Path file, byte[] bytes) throws IOException {
        Path half = file.resolveSibling(file.getFileName() + ".new");
        Files.write(half, bytes);
        Files.move(half, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }
}

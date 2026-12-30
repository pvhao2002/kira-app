package com.kira.speed.store;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Runs, the table of the week and the numbers of the day, on a clock that is set by hand. */
class StoreTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ANN = "rider-ann-0000001";
    private static final String BO = "rider-bo-00000002";
    @TempDir
    Path dir;
    /** Wednesday noon in Vietnam. */
    private long now = Instant.parse("2026-12-30T05:00:00Z").toEpochMilli();
    private Runs runs;

    @BeforeEach
    void open() throws IOException {
        runs = new Runs(dir, JSON, () -> now, 3);
    }

    private Tops tops() throws IOException {
        return new Tops(dir, JSON, () -> now, runs);
    }

    private long files() throws IOException {
        try (Stream<Path> all = Files.list(dir.resolve("runs"))) {
            return all.count();
        }
    }

    private void days(int n) {
        now += TimeUnit.DAYS.toMillis(n);
    }

    @Test
    void aRunComesBackAsItWas() throws IOException {
        Run run = Runway.run("Hào", 0, 60_000);
        String id = runs.save(run);
        assertTrue(id.matches("[A-Z2-9]{8}"), id);
        assertEquals(run, new Runs(dir, JSON, () -> now, 3).open(id));
        assertNotEquals(id, runs.save(run));
    }

    @Test
    void anIdCannotLeaveTheFolder() throws IOException {
        Files.writeString(dir.resolve("top.json"), "{}");
        for (String id : new String[]{null, "", "../top", "..%2Ftop", "AAAAAAA/", "abcdefgh", "ZZZZZZZZ"}) assertNull(runs.open(id));
    }

    @Test
    void aRunIsKeptAsLongAsItIsOpened() throws IOException {
        String used = runs.save(Runway.run("Hào", 0, 60_000));
        String left = runs.save(Runway.run("Tí", 0, 61_000));
        days(20);
        assertNotNull(runs.open(used));
        days(20);
        runs.save(Runway.run("Bo", 0, 62_000));
        assertNotNull(runs.open(used));
        assertNull(runs.open(left));
    }

    @Test
    void theOldestMakesRoom() throws IOException {
        String first = runs.save(Runway.run("Hào", 0, 60_000));
        for (int i = 0; i < 3; i++) {
            now += 1000;
            runs.save(Runway.run("Tí", 0, 61_000));
        }
        assertEquals(3, files());
        assertNull(runs.open(first));
    }

    @Test
    void theTableHoldsTheBestOfEveryRider() throws IOException {
        Tops tops = tops();
        assertEquals(1, tops.enter(ANN, Runway.run("Ann", 0, 60_000)));
        assertEquals(1, tops.enter(BO, Runway.run("Bo", 0, 58_000)));
        assertEquals(2, tops.enter(ANN, Runway.run("Ann", 0, 65_000)), "slower than before: the old row stays");
        assertEquals(1, tops.enter(ANN, Runway.run("Ann", 0, 55_000)));
        List<Tops.Row> rows = tops.of(0).rows();
        assertEquals(List.of("Ann", "Bo"), rows.stream().map(Tops.Row::name).toList());
        assertEquals(55_000, rows.getFirst().ms());
        assertNotNull(runs.open(rows.getFirst().run()));
        assertEquals(2, files(), "the run of the row that went is gone, too");
        assertTrue(tops.of(1).rows().isEmpty());
        assertEquals(rows, tops().of(0).rows(), "it outlives a restart");
    }

    @Test
    void driftPointsHaveATableOfTheirOwn() throws IOException {
        Tops tops = tops();
        tops.enter(ANN, Runway.run("Ann", 0, 60_000));
        assertEquals(1, tops.drift(ANN, Runway.drift("Ann", 0, 60_000, 4_000)));
        assertEquals(1, tops.drift(BO, Runway.drift("Bo", 0, 90_000, 5_000)));
        assertEquals(2, tops.drift(ANN, Runway.drift("Ann", 0, 50_000, 3_000)), "fewer than before: the old row stays");
        assertEquals(0, tops.drift(ANN, Runway.run("Ann", 0, 60_000)), "without points there is no row");
        List<Tops.Row> rows = tops.drifts(0).rows();
        assertEquals(List.of(5_000, 4_000), rows.stream().map(Tops.Row::points).toList());
        assertEquals(1, tops.of(0).rows().size());
        assertEquals(1, files(), "nobody races against points");
        assertEquals(rows, tops().drifts(0).rows(), "it outlives a restart");
    }

    @Test
    void theRushHourHasATableOfItsOwn() throws IOException {
        Tops tops = tops();
        assertEquals(1, tops.rush(ANN, Runway.rush("Ann", 0, 20_000, 900)));
        assertEquals(1, tops.rush(BO, Runway.rush("Bo", 0, 30_000, 1_200)));
        assertEquals(0, tops.rush(ANN, Runway.rush("Ann", 0, 20_000, 0)));
        assertEquals(List.of(1_200, 900), tops.rushes(0).rows().stream().map(Tops.Row::points).toList());
        assertTrue(tops.drifts(0).rows().isEmpty());
        assertTrue(tops.of(0).rows().isEmpty());
        assertEquals(tops.rushes(0), tops().rushes(0), "it outlives a restart");
    }

    @Test
    void aTableFromBeforeThePointsIsStillGood() throws IOException {
        Files.writeString(dir.resolve("top.json"), "{\"week\":\"2026-12-28\",\"maps\":{\"0\":[{\"rider\":\"" + ANN + "\",\"name\":\"Ann\",\"look\":[0,0,0,0,0,0,0],\"ms\":50000,\"run\":\"AAAAAAAA\"}]}}");
        Tops tops = tops();
        assertEquals("Ann", tops.of(0).rows().getFirst().name());
        assertTrue(tops.drifts(0).rows().isEmpty());
        assertEquals(1, tops.drift(BO, Runway.drift("Bo", 0, 90_000, 5_000)));
        assertEquals(1, tops.rush(BO, Runway.rush("Bo", 0, 30_000, 1_200)));
    }

    @Test
    void onlyTheUsualNumberOfLapsCounts() throws IOException {
        Run odd = new Run(0, 1, 60_000, "Ann", List.of(0, 0, 0, 0, 0, 0, 0), 1332, Runway.path(60_000, 0.04));
        assertEquals(0, tops().enter(ANN, odd));
        assertEquals(0, tops().enter("kurz", Runway.run("Ann", 0, 60_000)));
        assertEquals(0, tops().enter(null, Runway.run("Ann", 0, 60_000)));
        assertEquals(0, files());
    }

    @Test
    void everyMondayItStartsAnew() throws IOException {
        Tops tops = tops();
        assertEquals("2026-12-28", tops.of(0).week());
        tops.enter(ANN, Runway.run("Ann", 0, 60_000));
        now = Instant.parse("2027-01-03T16:59:59Z").toEpochMilli();
        assertEquals(1, tops.of(0).rows().size());
        now += 1000; // midnight in Vietnam
        assertEquals("2027-01-04", tops.of(0).week());
        assertTrue(tops.of(0).rows().isEmpty());
        assertEquals(1, tops.enter(BO, Runway.run("Bo", 0, 70_000)));
    }

    @Test
    void aBrokenFileIsNoReasonToStop() throws IOException {
        Files.writeString(dir.resolve("top.json"), "{\"week\":");
        assertTrue(tops().of(0).rows().isEmpty());
        Files.writeString(dir.resolve("counts.csv"), "Unsinn\n2026-12-30,1,x\n");
        new Counts(dir, () -> now).add("race");
    }

    @Test
    void countsByDay() throws IOException {
        Counts counts = new Counts(dir, () -> now);
        counts.add("new");
        counts.add("race");
        counts.add("race");
        counts.add("hack\n");
        days(1);
        new Counts(dir, () -> now).add("race");
        assertEquals("""
                day,new,visit,back,first,race,challenge,accept,clip
                2026-12-30,1,0,0,0,2,0,0,0
                2026-12-31,0,0,0,0,1,0,0,0
                """, Files.readString(dir.resolve("counts.csv")));
    }
}

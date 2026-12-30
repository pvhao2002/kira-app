package com.kira.speed.store;

import org.junit.jupiter.api.Test;

import java.util.Base64;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

class RunTest {
    private static final Run GOOD = Runway.run("Hào", 0, 60_000);

    private static Run with(int map, int laps, int ms, String name, List<Integer> look, String path) {
        return new Run(map, laps, ms, name, look, 1332, path);
    }

    @Test
    void keepsAGoodRunAndCleansTheName() {
        Run clean = with(0, 2, 60_000, "  Bảo\u202e Trâm ", GOOD.look(), GOOD.path()).clean();
        assertNotNull(clean);
        assertEquals("Bảo Trâm", clean.name());
        assertEquals(GOOD.path(), clean.path());
    }

    @Test
    void refusesWhatNoRaceCanBe() {
        String path = GOOD.path();
        assertNull(with(-1, 2, 60_000, "Hào", GOOD.look(), path).clean());
        assertNull(with(99, 2, 60_000, "Hào", GOOD.look(), path).clean());
        assertNull(with(0, 0, 60_000, "Hào", GOOD.look(), path).clean());
        assertNull(with(0, 6, 60_000, "Hào", GOOD.look(), path).clean());
        assertNull(with(11, 2, 200_000, "Hào", GOOD.look(), Runway.path(200_000, 0.05)).clean(), "a one-way road is driven once");
        assertNull(with(0, 2, 60_000, " ", GOOD.look(), path).clean());
        assertNull(with(0, 2, 60_000, null, GOOD.look(), path).clean());
        assertNull(with(0, 2, 60_000, "Hào", GOOD.look(), null).clean());
        assertNull(with(0, 2, 60_000, "Hào", GOOD.look(), "kh\u00f4ng ph\u1ea3i").clean());
        assertNull(with(0, 2, 60_000, "Hào", GOOD.look(), Base64.getEncoder().encodeToString(new byte[15])).clean());
        assertNull(new Run(0, 2, 60_000, "Hào", GOOD.look(), 0, path).clean());
    }

    @Test
    void refusesATimeThePathDoesNotShow() {
        assertNull(with(0, 2, 20_000, "Hào", GOOD.look(), GOOD.path()).clean(), "the path goes on for much longer");
        assertNull(with(0, 2, 60_000, "Hào", GOOD.look(), Runway.path(60_000, 0.02)).clean(), "less than half of the way");
        assertNull(with(0, 2, 16_000, "Hào", GOOD.look(), Runway.path(16_000, 0.17)).clean(), "faster than anything in the game");
    }

    @Test
    void refusesPointsThePathDoesNotShow() {
        // 2700 m at sin 45°, ten points a metre, five times at most.
        assertEquals(60_000, Runway.drift("Hào", 0, 60_000, 60_000).clean().points());
        assertNull(Runway.drift("Hào", 0, 60_000, 200_000).clean());
        assertNull(Runway.drift("Hào", 0, 60_000, -1).clean());
        assertNull(new Run(0, 2, 60_000, "Hào", GOOD.look(), 1332, GOOD.path(), 500).clean(), "straight ahead there are none");
    }

    @Test
    void theRushHourMayEndAnywhere() {
        assertEquals(3_000, Runway.rush("Hào", 0, 8_000, 3_000).rushed().points());
        assertNull(Runway.rush("Hào", 0, 8_000, 3_000).clean(), "but a race may not");
        assertNull(Runway.rush("Hào", 0, 8_000, 30_000).rushed(), "nobody meets so many in 320 m");
        assertNull(Runway.rush("Hào", 0, 8_000, -1).rushed());
        assertNull(with(99, 1, 8_000, "Hào", GOOD.look(), Runway.path(8_000, 0.04)).rushed());
        assertNull(with(0, 2, 8_000, "Hào", GOOD.look(), Runway.path(8_000, 0.17)).rushed(), "faster than anything in the game");
    }

    @Test
    void anUnknownLookBecomesTheFreeOne() {
        assertEquals(List.of(0, 0, 0, 0, 0, 0, 0), with(0, 2, 60_000, "Hào", List.of(900), GOOD.path()).clean().look());
    }
}

package com.kira.speed.race;

import com.kira.speed.race.Messages.Caught;
import com.kira.speed.race.Messages.Emote;
import com.kira.speed.race.Messages.Err;
import com.kira.speed.race.Messages.Fin;
import com.kira.speed.race.Messages.Go;
import com.kira.speed.race.Messages.Joined;
import com.kira.speed.race.Messages.Left;
import com.kira.speed.race.Messages.Load;
import com.kira.speed.race.Messages.Out;
import com.kira.speed.race.Messages.Result;
import com.kira.speed.race.Messages.RoomView;
import com.kira.speed.race.Messages.Use;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RoomsTest {
    private static final int[] LOOK = {0, 0, 0, 0, 0, 0};

    private long now = 1_000_000;
    private final Rooms rooms = new Rooms(() -> now, new Random(1));

    /** A connection that remembers what it was told. */
    private static final class Wire implements Outbound {
        final List<Object> messages = new ArrayList<>();
        final List<byte[]> snapshots = new ArrayList<>();
        String closed;

        @Override
        public void send(Object message) {
            messages.add(message);
        }

        @Override
        public void snapshot(byte[] frame) {
            snapshots.add(frame);
        }

        @Override
        public void close(String reason) {
            closed = reason;
        }

        <T> T last(Class<T> type) {
            for (int i = messages.size() - 1; i >= 0; i--) {
                if (type.isInstance(messages.get(i))) return type.cast(messages.get(i));
            }
            return null;
        }

        String error() {
            Err err = last(Err.class);
            return err == null ? null : err.code();
        }
    }

    private final class Client {
        Wire wire = new Wire();
        Player player;

        Client(String name) {
            player = rooms.connect(wire);
            rooms.hello(player, name, LOOK);
        }

        String code() {
            return wire.last(Joined.class).room();
        }

        RoomView room() {
            return wire.last(RoomView.class);
        }

        int slot() {
            return wire.last(Joined.class).slot();
        }

        void drop() {
            rooms.disconnect(player);
        }

        void comeBack(String key) {
            Wire old = wire;
            wire = new Wire();
            player = rooms.connect(wire);
            rooms.hello(player, "again", LOOK);
            rooms.back(player, old.last(Joined.class).room(), key);
        }

        String key() {
            return wire.last(Joined.class).key();
        }

        void drive(double progress) {
            rooms.state(player, FramesTest.state(now, 1, 0, 1, 30, 0, progress));
        }
    }

    private Client[] group(int size) {
        Client[] all = new Client[size];
        all[0] = new Client("P0");
        rooms.create(all[0].player, 1, 2, "race", false, 1);
        for (int i = 1; i < size; i++) {
            all[i] = new Client("P" + i);
            rooms.join(all[i].player, all[0].code());
        }
        return all;
    }

    /** Lets time pass the way the game loop does. */
    private void pass(long ms) {
        for (long end = now + ms; now < end; ) {
            now = Math.min(end, now + 50);
            rooms.tick();
        }
    }

    /** Started, loaded and past GO. */
    private Client[] racing(int size) {
        Client[] all = group(size);
        rooms.start(all[0].player);
        for (Client c : all) rooms.loaded(c.player, c.wire.last(Load.class).race());
        pass(Rooms.GO_LEAD);
        return all;
    }

    /** Drives everyone at a steady pace: laps per minute by client. */
    private void drive(Client[] all, long ms, double... lapsPerMinute) {
        long start = now;
        for (long end = now + ms; now < end; ) {
            pass(50);
            for (int i = 0; i < lapsPerMinute.length; i++) {
                double before = all[i].player.progress();
                if (lapsPerMinute[i] > 0) all[i].drive(before + lapsPerMinute[i] / 60_000 * 50);
            }
        }
        assertTrue(now >= start);
    }

    private void finish(Client c) {
        rooms.finish(c.player, c.wire.last(Go.class).race(), (int) (now - c.wire.last(Go.class).startAt()));
    }

    // --- joining -----------------------------------------------------------------------------------------------------

    @Test
    void aPrivateRoomIsJoinedByCode() {
        Client[] all = group(2);
        RoomView room = all[1].room();
        assertEquals(room, all[0].room());
        assertFalse(room.open());
        assertEquals("LOBBY", room.phase());
        assertEquals(1, room.map());
        assertEquals(2, room.laps());
        assertEquals(List.of("P0", "P1"), room.seats().stream().map(Messages.SeatView::name).toList());
        assertEquals(all[0].slot(), room.host());
        assertTrue(room.code().matches("[A-HJ-NP-Z2-9]{5}"));
    }

    @Test
    void codesAreReadLeniently() {
        Client host = new Client("Host");
        rooms.create(host.player, 0, 1, "race", false, 1);
        Client guest = new Client("Guest");
        rooms.join(guest.player, " " + host.code().toLowerCase() + " ");
        assertEquals(host.code(), guest.code());
    }

    @Test
    void anUnknownRoomAndAFullRoomAreRefused() {
        Client lost = new Client("Lost");
        rooms.join(lost.player, "ZZZZZ");
        assertEquals("not-found", lost.wire.error());
        rooms.join(lost.player, null);
        assertEquals("not-found", lost.wire.error());
        Client[] all = group(8);
        Client ninth = new Client("Ninth");
        rooms.join(ninth.player, all[0].code());
        assertEquals("full", ninth.wire.error());
        assertNull(ninth.wire.last(Joined.class));
        assertEquals(8, all[0].room().seats().size());
    }

    @Test
    void joiningAnotherRoomLeavesTheFirst() {
        Client[] all = group(2);
        rooms.create(all[1].player, 0, 1, "race", false, 1);
        assertNotEquals(all[0].code(), all[1].code());
        assertEquals(1, all[0].room().seats().size());
    }

    @Test
    void quickPlayFillsTheFullestOpenLobby() {
        Client[] closed = group(3);
        Client a = new Client("A");
        rooms.quick(a.player);
        assertNotEquals(closed[0].code(), a.code(), "never a private room");
        Client b = new Client("B");
        rooms.quick(b.player);
        assertEquals(a.code(), b.code());
        assertTrue(b.room().open());

        rooms.start(a.player); // now loading
        Client c = new Client("C");
        rooms.quick(c.player);
        assertNotEquals(a.code(), c.code(), "never a room that is racing");
        for (int i = 0; i < 7; i++) rooms.quick(new Client("F" + i).player);
        assertEquals(8, c.room().seats().size());
        Client d = new Client("D");
        rooms.quick(d.player);
        assertNotEquals(c.code(), d.code(), "never a full room");
    }

    @Test
    void anEmptyRoomDisappears() {
        Client[] all = group(2);
        String code = all[0].code();
        for (Client c : all) rooms.leave(c.player);
        assertEquals(0, rooms.size());
        assertEquals("left", all[0].wire.last(Left.class).reason());
        rooms.join(all[0].player, code);
        assertEquals("not-found", all[0].wire.error());
    }

    @Test
    void namesAreCleanedAndUnusableOnesRefused() {
        assertEquals("Hào", new Client("  Ha\u0300o ").player.name());
        assertEquals("<b>x</b>", new Client("<b>x</b>").player.name());
        assertEquals("abcd", new Client("ab\u202ecd").player.name());
        for (String bad : Arrays.asList("", "   ", "\u200b", null, "a".repeat(17), "x" + "\u0301".repeat(60))) {
            Client c = new Client(bad);
            assertEquals("name", c.wire.error());
            rooms.create(c.player, 0, 1, "race", false, 1);
            assertNull(c.wire.last(Joined.class), "nobody plays without a name");
        }
    }

    @Test
    void aLookWithUnknownNumbersFallsBackToTheFreeOne() {
        Client c = new Client("C");
        rooms.create(c.player, 0, 1, "race", false, 1);
        rooms.look(c.player, new int[]{3, 2, 1, 0, 5, 4, 1});
        assertEquals(List.of(3, 2, 1, 0, 5, 4, 1), c.room().seats().get(0).look());
        for (int[] bad : new int[][]{null, {}, {1, 2, 3}, {0, 0, 0, 0, 0, 0}, {-1, 0, 0, 0, 0, 0, 0}, {64, 0, 0, 0, 0, 0, 0}}) {
            rooms.look(c.player, bad);
            assertEquals(List.of(0, 0, 0, 0, 0, 0, 0), c.room().seats().get(0).look());
        }
    }

    // --- lobby -------------------------------------------------------------------------------------------------------

    @Test
    void onlyTheHostChoosesTheMapAndOnlyInTheLobby() {
        Client[] all = group(2);
        rooms.choose(all[1].player, 9, 5, "race", false, 1);
        assertEquals(1, all[0].room().map());
        rooms.choose(all[0].player, 9, 5, "race", false, 1);
        assertEquals(9, all[1].room().map());
        assertEquals(5, all[1].room().laps());
        for (int[] bad : new int[][]{{-2, 1}, {Rooms.MAPS, 1}, {0, 0}, {0, 6}}) {
            rooms.choose(all[0].player, bad[0], bad[1], "race", false, 1);
            assertEquals(9, all[1].room().map());
        }
        rooms.start(all[0].player);
        rooms.choose(all[0].player, 0, 1, "race", false, 1);
        assertEquals(9, all[1].room().map());
    }

    @Test
    void aMapLeftToChanceIsDrawnWhenTheRaceLoads() {
        Client[] all = group(2);
        var drawn = new java.util.HashSet<Integer>();
        int before = -1;
        for (int i = 0; i < 160; i++) {
            rooms.choose(all[0].player, Rooms.RANDOM, 1, "race", false, 1);
            assertEquals(Rooms.RANDOM, all[1].room().map(), "nobody knows yet");
            rooms.start(all[0].player);
            Load load = all[0].wire.last(Load.class);
            assertEquals(load, all[1].wire.last(Load.class));
            assertTrue(load.map() >= 0 && load.map() < Rooms.MAPS);
            assertNotEquals(before, load.map(), "never the same twice in a row");
            before = load.map();
            drawn.add(before);
            // Everyone gives up, back to the lobby.
            for (Client c : all) rooms.loaded(c.player, load.race());
            pass(11 * 60_000);
            assertEquals("LOBBY", all[0].room().phase());
            assertEquals(load.map(), all[0].wire.last(Result.class).map());
            assertEquals(Rooms.RANDOM, all[0].room().map(), "the choice stays for the next race");
        }
        assertEquals(Rooms.MAPS, drawn.size());
    }

    @Test
    void aRoadWithTwoEndsIsDrivenOnceAndALongLoopLeftToChanceToo() {
        assertEquals(3, Rooms.laps(0, 3, false));
        assertEquals(3, Rooms.laps(0, 3, true));
        assertEquals(3, Rooms.laps(10, 3, false), "the host asked for three times UTE");
        assertEquals(1, Rooms.laps(10, 3, true));
        assertEquals(1, Rooms.laps(15, 3, true), "once round the lake is a whole race");
        assertEquals(3, Rooms.laps(16, 3, false));
        assertEquals(1, Rooms.laps(16, 3, true), "so is once round Hà Giang");
        assertEquals(1, Rooms.laps(20, 3, true), "and once round the university village");
        assertTrue(Rooms.validRace(21, 2, "race", 1) && !Rooms.validRace(22, 2, "race", 1), "the client has twenty-two maps");
        for (int map : new int[]{11, 12, 17, 18, 19}) {
            assertEquals(1, Rooms.laps(map, 3, false));
            assertEquals(1, Rooms.laps(map, 3, true));
        }
    }

    @Test
    void aRoadAcrossTheCityIsWonOnTheFirstRun() {
        Client[] all = group(2);
        rooms.choose(all[0].player, 12, 3, "race", false, 1);
        assertEquals(12, all[1].room().map());
        assertEquals(1, all[1].room().laps(), "there is no second lap on a road with two ends");
        rooms.start(all[0].player);
        Load load = all[1].wire.last(Load.class);
        assertEquals(12, load.map());
        assertEquals(1, load.laps());
        for (Client c : all) rooms.loaded(c.player, load.race());
        pass(Rooms.GO_LEAD);
        drive(all, 60_000, 1.02, 0.7);
        finish(all[0]);
        assertEquals(all[0].slot(), all[1].wire.last(Fin.class).slot());
    }

    @Test
    void onlyTheHostStartsTheRace() {
        Client[] all = group(3);
        for (Client c : all) rooms.ready(c.player, true);
        pass(5_000);
        assertNull(all[0].wire.last(Load.class), "being ready is not enough");
        rooms.start(all[1].player);
        assertNull(all[0].wire.last(Load.class));
        rooms.start(all[0].player);
        Load load = all[2].wire.last(Load.class);
        assertEquals(1, load.map());
        assertEquals(2, load.laps());
        assertEquals(3, load.grid().size());
        assertEquals("LOADING", all[2].room().phase());
    }

    @Test
    void losingTheHostDoesNotStartTheRace() {
        Client[] all = group(4);
        for (int i = 1; i < 4; i++) rooms.ready(all[i].player, true);
        all[0].drop();
        pass(1_000);
        assertNull(all[1].wire.last(Load.class), "the host was still choosing a street");
        rooms.leave(all[1].player);
        assertNull(all[2].wire.last(Load.class));
        rooms.start(all[2].player);
        assertEquals(2, all[3].wire.last(Load.class).grid().size());
    }

    @Test
    void theHostStartsWithoutWaitingButNotAlone() {
        Client host = new Client("Host");
        rooms.create(host.player, 0, 1, "race", false, 1);
        rooms.start(host.player);
        assertNull(host.wire.last(Load.class));
        assertEquals("alone", host.wire.error());
        Client guest = new Client("Guest");
        rooms.join(guest.player, host.code());
        rooms.start(guest.player);
        assertNull(guest.wire.last(Load.class));
        rooms.start(host.player);
        assertNotNull(guest.wire.last(Load.class));
    }

    @Test
    void aLeavingHostHandsOver() {
        Client[] all = group(3);
        rooms.leave(all[0].player);
        assertEquals(all[1].slot(), all[2].room().host());
        rooms.choose(all[1].player, 3, 3, "race", false, 1);
        assertEquals(3, all[2].room().map());
        all[1].drop();
        assertEquals(all[2].slot(), all[2].room().host(), "a host without a connection cannot start anything");
    }

    @Test
    void someoneBlockingAnOpenRoomIsMovedOutAfterThreeMinutes() {
        Client a = new Client("A");
        Client b = new Client("B");
        rooms.quick(a.player);
        rooms.quick(b.player);
        pass(100_000);
        rooms.ready(b.player, true);
        pass(100_000);
        assertEquals("idle", a.wire.last(Left.class).reason());
        assertEquals(1, b.room().seats().size());
        assertNull(b.wire.last(Left.class));
    }

    @Test
    void aHostWaitingForFriendsIsNotThrownOut() {
        Client host = new Client("Host");
        rooms.create(host.player, 0, 1, "race", false, 1);
        pass(15 * 60_000);
        assertNull(host.wire.last(Left.class));
        pass(20 * 60_000);
        assertEquals("idle", host.wire.last(Left.class).reason());
        assertEquals(0, rooms.size());
    }

    @Test
    void theRoomSurvivesWhileTheHostSharesTheLink() {
        Client host = new Client("Host");
        rooms.create(host.player, 0, 1, "race", false, 1);
        String key = host.key();
        String code = host.code();
        host.drop(); // the phone suspends the browser when the player opens the chat app
        pass(90_000);
        Client guest = new Client("Guest");
        rooms.join(guest.player, code);
        assertEquals(2, guest.room().seats().size());
        host.comeBack(key);
        assertEquals(code, host.code());
        assertEquals("Host", host.room().seats().get(0).name());
        guest.drop();
        pass(125_000);
        assertEquals(1, host.room().seats().size());
    }

    // --- race --------------------------------------------------------------------------------------------------------

    @Test
    void goComesOnceEveryoneHasLoaded() {
        Client[] all = group(2);
        rooms.start(all[0].player);
        int race = all[0].wire.last(Load.class).race();
        rooms.loaded(all[0].player, race);
        pass(1000);
        assertNull(all[0].wire.last(Go.class));
        rooms.loaded(all[1].player, race + 1); // left over from another race
        assertNull(all[0].wire.last(Go.class));
        rooms.loaded(all[1].player, race);
        assertEquals(now + 4500, all[1].wire.last(Go.class).startAt());
        assertEquals("RACING", all[1].room().phase());
    }

    @Test
    void goDoesNotWaitForeverForASlowDevice() {
        Client[] all = group(2);
        rooms.start(all[0].player);
        long asked = now;
        pass(Room.LOAD_LIMIT - 100);
        assertNull(all[0].wire.last(Go.class));
        pass(200);
        assertTrue(all[0].wire.last(Go.class).startAt() >= asked + Room.LOAD_LIMIT + Rooms.GO_LEAD);
    }

    @Test
    void someoneDroppingWhileLoadingDoesNotHoldUpTheRest() {
        Client[] all = group(3);
        rooms.start(all[0].player);
        int race = all[0].wire.last(Load.class).race();
        rooms.loaded(all[0].player, race);
        rooms.loaded(all[1].player, race);
        all[2].drop();
        assertNotNull(all[0].wire.last(Go.class));
    }

    @Test
    void snapshotsCarryOnlyNews() {
        Client[] all = racing(3);
        all[0].drive(0.01);
        all[1].drive(0.01);
        all[1].drive(0.012);
        pass(50);
        byte[] snapshot = all[2].wire.snapshots.get(all[2].wire.snapshots.size() - 1);
        assertEquals(2, snapshot[1]);
        assertEquals(0.012f, Frames.progress(Arrays.copyOfRange(snapshot, 40, 76)));
        int sent = all[2].wire.snapshots.size();
        pass(200);
        assertEquals(sent, all[2].wire.snapshots.size(), "nothing new, nothing sent");
    }

    @Test
    void statesBeforeTheRaceAndFromOutsideAreIgnored() {
        Client[] all = group(2);
        all[0].drive(0.01);
        pass(50);
        assertTrue(all[1].wire.snapshots.isEmpty());
        Client outside = new Client("Outside");
        outside.drive(0.01);
        rooms.state(outside.player, new byte[3]);
        assertNull(outside.wire.closed);
    }

    @Test
    void theFirstFinishGivesTheRestThirtySeconds() {
        Client[] all = racing(3);
        drive(all, 60_000, 2.05, 1.5, 1);
        finish(all[0]);
        Fin fin = all[2].wire.last(Fin.class);
        assertEquals(all[0].slot(), fin.slot());
        assertEquals(now + 30_000, fin.closeAt());
        drive(all, 21_000, 0, 1.5, 1);
        finish(all[1]);
        assertEquals(fin.closeAt(), all[2].wire.last(Fin.class).closeAt(), "the clock is not restarted");
        assertNull(all[0].wire.last(Result.class));
        drive(all, 10_000, 0, 0, 1);
        Result result = all[1].wire.last(Result.class);
        assertEquals(List.of(all[0].slot(), all[1].slot(), all[2].slot()), result.rows().stream().map(Messages.Row::slot).toList());
        assertNull(result.rows().get(2).ms());
        assertEquals("LOBBY", all[0].room().phase());
        assertTrue(all[0].room().seats().stream().noneMatch(s -> s.ready() || s.racing()));
    }

    @Test
    void theResultComesAtOnceWhenAllAreDoneAndIsOrderedByTime() {
        Client[] all = racing(2);
        drive(all, 62_000, 2, 2);
        int race = all[0].wire.last(Go.class).race();
        int ms = (int) (now - all[0].wire.last(Go.class).startAt());
        rooms.finish(all[0].player, race, ms);
        rooms.finish(all[1].player, race, ms - 40); // told us later, but was faster
        Result result = all[0].wire.last(Result.class);
        assertEquals(all[1].slot(), result.rows().get(0).slot());
        assertEquals(ms, result.rows().get(1).ms());
    }

    @Test
    void thoseWhoDidNotFinishRankByDistance() {
        Client[] all = racing(4);
        drive(all, 60_000, 2.05, 0.6, 1.4, 0.9);
        finish(all[0]);
        pass(30_000);
        Result result = all[0].wire.last(Result.class);
        assertEquals(List.of(all[0].slot(), all[2].slot(), all[3].slot(), all[1].slot()),
                result.rows().stream().map(Messages.Row::slot).toList());
    }

    @Test
    void impossibleFinishesAreIgnored() {
        Client[] all = racing(2);
        int race = all[0].wire.last(Go.class).race();
        pass(20_000);
        rooms.finish(all[0].player, race, 20_000);
        assertNull(all[1].wire.last(Fin.class), "no distance driven");
        drive(all, 60_000, 2.05, 1);
        long raceMs = now - all[0].wire.last(Go.class).startAt();
        rooms.finish(all[0].player, race, 29_999);
        rooms.finish(all[0].player, race, (int) raceMs - 3_100);
        rooms.finish(all[0].player, race, (int) raceMs + 3_100);
        rooms.finish(all[0].player, race - 1, (int) raceMs);
        assertNull(all[1].wire.last(Fin.class));
        rooms.finish(all[0].player, race, (int) raceMs - 200);
        assertEquals(raceMs - 200, all[1].wire.last(Fin.class).ms());
        rooms.finish(all[0].player, race, (int) raceMs - 900);
        assertEquals(raceMs - 200, all[1].wire.last(Fin.class).ms(), "only the first one counts");
    }

    @Test
    void teleportingDoesNotCount() {
        Client[] all = racing(2);
        pass(2000);
        all[0].drive(1.9);
        assertEquals(0, all[0].player.progress(), 1e-6);
        pass(100);
        assertTrue(all[1].wire.snapshots.isEmpty());
    }

    @Test
    void aBurstAfterALagIsAccepted() {
        Client[] all = racing(2);
        pass(10_000); // nothing arrived for ten seconds
        for (int i = 1; i <= 200; i++) all[0].drive(i * 0.0016);
        assertEquals(0.32, all[0].player.progress(), 1e-3);
    }

    @Test
    void someoneArrivingMidRaceWaitsForTheNextOne() {
        Client[] all = racing(2);
        Client late = new Client("Late");
        rooms.join(late.player, all[0].code());
        assertEquals("RACING", late.room().phase());
        assertFalse(late.room().seats().get(2).racing());
        late.drive(0.01);
        drive(all, 60_000, 2.05, 2.02);
        assertTrue(late.wire.snapshots.isEmpty());
        finish(all[0]);
        finish(all[1]);
        assertEquals(2, all[0].wire.last(Result.class).rows().size());
        assertNotNull(late.wire.last(Result.class));
        rooms.start(all[0].player);
        assertEquals(3, late.wire.last(Load.class).grid().size());
    }

    @Test
    void aDroppedRacerComesBackWithItsKey() {
        Client[] all = racing(2);
        drive(all, 30_000, 1, 1);
        String key = all[0].key();
        int slot = all[0].slot();
        all[0].drop();
        assertTrue(all[1].room().seats().get(0).away());
        pass(14_000);
        all[0].comeBack(key);
        assertEquals(slot, all[0].slot());
        assertEquals("P0", all[0].room().seats().get(0).name());
        assertFalse(all[1].room().seats().get(0).away());
        assertNotNull(all[0].wire.last(Go.class), "a client that missed GO learns the start time");
        all[0].drive(0.75); // it kept driving meanwhile
        assertEquals(0.75, all[0].player.progress(), 1e-6);
    }

    @Test
    void aFinishDuringTheDropStillCounts() {
        Client[] all = racing(2);
        drive(all, 58_000, 2, 1);
        int race = all[0].wire.last(Go.class).race();
        String key = all[0].key();
        all[0].drop();
        pass(10_000);
        all[0].comeBack(key);
        all[0].drive(2.0);
        rooms.finish(all[0].player, race, 60_000);
        assertEquals(60_000, all[1].wire.last(Fin.class).ms());
    }

    @Test
    void afterFifteenSecondsADroppedRacerIsOutButKeepsTheSeat() {
        Client[] all = racing(2);
        drive(all, 20_000, 1, 1);
        String key = all[0].key();
        all[0].drop();
        drive(new Client[]{all[1]}, 16_000, 2.5);
        all[0].comeBack(key);
        assertFalse(all[0].room().seats().get(0).racing());
        drive(new Client[]{all[1]}, 30_000, 2.5);
        finish(all[1]);
        Result result = all[1].wire.last(Result.class);
        assertEquals(2, result.rows().size());
        assertNull(result.rows().get(1).ms());
    }

    @Test
    void nobodyElseCanTakeASeat() {
        Client[] all = racing(2);
        all[0].drop();
        Client thief = new Client("Thief");
        for (String key : new String[]{"", null, "0000", all[0].key().toLowerCase()}) {
            rooms.back(thief.player, all[0].code(), key);
            assertEquals("gone", thief.wire.error());
        }
        assertNull(thief.wire.last(Joined.class));
        assertTrue(all[1].room().seats().get(0).away());
    }

    @Test
    void aSecondTabWithTheKeyReplacesTheFirst() {
        Client[] all = group(2);
        Wire first = all[0].wire;
        Player before = all[0].player;
        all[0].comeBack(all[0].key());
        assertEquals("replaced", first.closed);
        rooms.disconnect(before); // the old socket closes later
        assertFalse(all[1].room().seats().get(0).away());
        assertEquals(2, all[1].room().seats().size());
    }

    @Test
    void aRaceEveryoneLeftEndsAndTheRoomGoes() {
        Client[] all = racing(2);
        rooms.leave(all[0].player);
        assertEquals(1, rooms.size());
        all[1].drop();
        pass(130_000);
        assertEquals(0, rooms.size());
    }

    @Test
    void aRaceNobodyFinishesEndsByItself() {
        Client[] all = racing(2);
        pass(10 * 60_000 + 1000);
        assertNotNull(all[0].wire.last(Result.class));
        assertEquals("LOBBY", all[0].room().phase());
    }

    @Test
    void manyLapsOfALongLoopGetTheTimeTheyNeed() {
        Client[] all = group(2);
        rooms.choose(all[0].player, 10, 5, "race", false, 1);
        rooms.start(all[0].player);
        for (Client c : all) rooms.loaded(c.player, c.wire.last(Load.class).race());
        pass(Rooms.GO_LEAD);
        // Two and a quarter minutes a lap: nobody in a hurry, over five kilometres each time round.
        drive(all, 11 * 60_000, 0.445, 0.4);
        assertNull(all[0].wire.last(Result.class), "cut off on the last lap");
        drive(all, 20_000, 0.445, 0.4);
        finish(all[0]);
        assertEquals(all[0].slot(), all[1].wire.last(Fin.class).slot());
    }

    @Test
    void thereIsALimitOnRooms() {
        for (int i = 0; i < Rooms.MAX_ROOMS; i++) rooms.create(new Client("R" + i).player, 0, 1, "race", false, 1);
        Client c = new Client("C");
        rooms.create(c.player, 0, 1, "race", false, 1);
        assertEquals("crowded", c.wire.error());
        assertEquals(Rooms.MAX_ROOMS, rooms.size());
    }

    @Test
    void showsAFaceToEveryoneElseOnceASecond() {
        Client[] all = group(3);
        rooms.emote(all[1].player, 4);
        assertEquals(new Emote(1, 4), all[0].wire.last(Emote.class));
        assertEquals(new Emote(1, 4), all[2].wire.last(Emote.class));
        assertNull(all[1].wire.last(Emote.class));

        now += 500;
        rooms.emote(all[1].player, 5);
        assertEquals(new Emote(1, 4), all[0].wire.last(Emote.class));
        rooms.emote(all[2].player, 0);
        assertEquals(new Emote(2, 0), all[0].wire.last(Emote.class));
        now += 500;
        rooms.emote(all[1].player, 7);
        assertEquals(new Emote(1, 7), all[0].wire.last(Emote.class));
    }

    @Test
    void knowsEightFaces() {
        Client[] all = group(2);
        rooms.emote(all[1].player, 8);
        rooms.emote(all[1].player, -1);
        rooms.emote(new Client("alone").player, 1);
        assertNull(all[0].wire.last(Emote.class));
    }

    // --- voices ------------------------------------------------------------------------------------------------------

    private static final List<Messages.Server> SERVERS = List.of(new Messages.Server(List.of("stun:x"), null, null));

    private List<Integer> voices(Client c) {
        return c.wire.last(RoomView.class).seats().stream().filter(Messages.SeatView::voice).map(Messages.SeatView::slot).toList();
    }

    @Test
    void bringsThoseTogetherWhoWantToTalk() {
        Client[] all = group(3);
        rooms.voice(all[0].player, true, SERVERS);
        assertEquals(SERVERS, all[0].wire.last(Messages.Ice.class).servers());
        assertNull(all[1].wire.last(Messages.Ice.class));
        rooms.voice(all[2].player, true, SERVERS);
        assertEquals(List.of(0, 2), voices(all[1]));

        rooms.signal(all[0].player, 2, "offer", "v=0");
        assertEquals(new Messages.Signal(0, "offer", "v=0"), all[2].wire.last(Messages.Signal.class));
        assertNull(all[1].wire.last(Messages.Signal.class));

        rooms.voice(all[0].player, false, SERVERS);
        assertEquals(List.of(2), voices(all[1]));
    }

    @Test
    void passesNothingToSomebodyWhoDoesNotTalkNorAnythingStrange() {
        Client[] all = group(3);
        rooms.voice(all[0].player, true, SERVERS);
        rooms.signal(all[0].player, 1, "offer", "v=0");
        rooms.signal(all[1].player, 0, "offer", "v=0");
        rooms.voice(all[1].player, true, SERVERS);
        rooms.signal(all[0].player, 0, "offer", "v=0");
        rooms.signal(all[0].player, 7, "offer", "v=0");
        rooms.signal(all[0].player, -1, "offer", "v=0");
        rooms.signal(all[0].player, 1, "hang", "v=0");
        rooms.signal(all[0].player, 1, "offer", null);
        rooms.signal(all[0].player, 1, "offer", "v".repeat(Room.SDP + 1));
        for (Client c : all) assertNull(c.wire.last(Messages.Signal.class));
    }

    @Test
    void doesNotCarryMoreThanItTakesToFindEachOther() {
        Client[] all = group(2);
        for (Client c : all) rooms.voice(c.player, true, SERVERS);
        for (int i = 0; i < 200; i++) rooms.signal(all[0].player, 1, "offer", "v=0");
        long heard = all[1].wire.messages.stream().filter(Messages.Signal.class::isInstance).count();
        assertEquals(Room.SIGNALS, heard);
        now += 60_000;
        rooms.signal(all[0].player, 1, "offer", "later");
        assertEquals("later", all[1].wire.last(Messages.Signal.class).sdp());
    }

    /** They would learn each other's address. */
    @Test
    void strangersDoNotTalk() {
        Client a = new Client("A");
        Client b = new Client("B");
        rooms.quick(a.player);
        rooms.quick(b.player);
        rooms.voice(a.player, true, SERVERS);
        rooms.voice(b.player, true, SERVERS);
        rooms.signal(a.player, 1, "offer", "v=0");
        assertNull(a.wire.last(Messages.Ice.class));
        assertNull(b.wire.last(Messages.Signal.class));
        assertEquals(List.of(), voices(a));
    }

    @Test
    void aLostLineEndsTheTalkUntilItIsAskedForAgain() {
        Client[] all = group(2);
        for (Client c : all) rooms.voice(c.player, true, SERVERS);
        Joined seat = all[1].wire.last(Joined.class);
        Client again = new Client("again");
        rooms.back(again.player, seat.room(), seat.key());
        assertEquals(List.of(0), voices(all[0]));
        rooms.voice(again.player, true, SERVERS);
        assertEquals(List.of(0, 1), voices(all[0]));
        rooms.disconnect(again.player);
        assertEquals(List.of(0), voices(all[0]));
    }

    // --- ways to play ------------------------------------------------------------------------------------------------

    private Client[] racing(int size, String mode) {
        Client[] all = group(size);
        rooms.choose(all[0].player, 1, 2, mode, false, 1);
        rooms.start(all[0].player);
        for (Client c : all) rooms.loaded(c.player, c.wire.last(Load.class).race());
        pass(Rooms.GO_LEAD);
        return all;
    }

    private static List<Integer> out(Client c) {
        return c.wire.messages.stream().filter(Out.class::isInstance).map(m -> ((Out) m).slot()).toList();
    }

    @Test
    void theHostChoosesHowItIsPlayedAndTheWeather() {
        Client[] all = group(2);
        assertEquals("race", all[1].room().mode());
        assertFalse(all[1].room().rain());
        rooms.choose(all[0].player, 1, 2, "knock", true, 1);
        assertEquals("knock", all[1].room().mode());
        assertTrue(all[1].room().rain());
        rooms.choose(all[1].player, 1, 2, "items", false, 1);
        rooms.choose(all[0].player, 1, 2, "stroll", false, 1);
        rooms.choose(all[0].player, 1, 2, "", false, 1);
        assertEquals("knock", all[1].room().mode(), "neither the guest nor a way that is for one alone");
        rooms.start(all[0].player);
        Load load = all[1].wire.last(Load.class);
        assertEquals("knock", load.mode());
        assertTrue(load.rain());
    }

    @Test
    void anOlderPageThatSaysNothingAboutItGetsAPlainRace() {
        Client one = new Client("old");
        rooms.create(one.player, 1, 2, null, false, 1);
        assertEquals("race", one.room().mode());
    }

    @Test
    void theLastOneIsOutOnceAllTheOthersHavePassedTheMark() {
        Client[] all = racing(4, "knock");
        // Marks at 2/3 and 4/3 of a lap.
        drive(all, 26_000, 2, 1.5, 1.6, 1);
        assertEquals(List.of(), out(all[0]));
        drive(all, 2_000, 2, 1.5, 1.6, 1);
        assertEquals(List.of(3), out(all[0]));
        assertEquals(List.of(3), out(all[3]), "they are told too");
        // They may drive on, but it does not count any more.
        drive(all, 23_000, 2, 1.5, 1.6, 3);
        assertEquals(List.of(3, 1), out(all[0]));
        drive(all, 8_000, 2, 1.5, 1.6, 3);
        finish(all[3]);
        assertNull(all[0].wire.last(Fin.class));
        finish(all[0]);
        drive(all, 14_000, 0, 0, 1.6);
        assertNull(all[0].wire.last(Result.class), "the last two race for the finish");
        finish(all[2]);
        Result result = all[3].wire.last(Result.class);
        assertEquals(List.of(0, 2, 1, 3), result.rows().stream().map(Messages.Row::slot).toList());
        assertEquals(List.of(false, false, true, true), result.rows().stream().map(Messages.Row::out).toList());
    }

    @Test
    void whoeverLeavesAKnockoutTakesTheNextMarkWithThem() {
        Client[] all = racing(4, "knock");
        rooms.leave(all[1].player);
        assertEquals(List.of(1), out(all[0]));
        drive(all, 32_000, 2, 0, 1.6, 1);
        assertEquals(List.of(1), out(all[0]), "nobody at the first mark");
        drive(all, 20_000, 2, 0, 1.6, 1);
        assertEquals(List.of(1, 3), out(all[0]));
    }

    @Test
    void whoeverComesBackHearsWhoIsOut() {
        Client[] all = racing(4, "knock");
        drive(all, 28_000, 2, 1.5, 1.6, 1);
        String key = all[2].key();
        all[2].drop();
        drive(all, 1_000, 2, 1.5);
        all[2].comeBack(key);
        drive(all, 5_000, 2, 1.5, 1.8, 1);
        assertEquals(List.of(3), out(all[2]));
        all[2].drop();
        all[2].comeBack(key);
        assertEquals(List.of(3), out(all[2]));
    }

    @Test
    void nobodyIsTakenOutOfAPlainRace() {
        Client[] all = racing(4);
        drive(all, 50_000, 2, 1.5, 1.6, 1);
        assertEquals(List.of(), out(all[0]));
    }

    // --- two teams ---------------------------------------------------------------------------------------------------

    private static List<Integer> teams(Client c) {
        return c.room().seats().stream().map(Messages.SeatView::team).toList();
    }

    @Test
    void whoeverComesInJoinsTheSmallerTeamAndMayChange() {
        Client[] all = group(4);
        assertEquals(List.of(0, 1, 0, 1), teams(all[0]));
        rooms.team(all[1].player, 0);
        assertEquals(List.of(0, 0, 0, 1), teams(all[3]));
        rooms.team(all[1].player, 2);
        rooms.team(all[1].player, -1);
        assertEquals(List.of(0, 0, 0, 1), teams(all[3]), "there are only two");
        rooms.join(new Client("late").player, all[0].code());
        assertEquals(List.of(0, 0, 0, 1, 1), teams(all[0]));
    }

    @Test
    void nobodyChangesTeamsInARace() {
        Client[] all = racing(2, "team");
        rooms.team(all[0].player, 1);
        assertEquals(List.of(0, 1), teams(all[1]));
    }

    @Test
    void aTeamIsNeverAloneOnTheRoad() {
        Client[] all = group(3);
        rooms.choose(all[0].player, 1, 2, "team", false, 1);
        rooms.team(all[1].player, 0);
        rooms.start(all[0].player);
        assertEquals("team", all[0].wire.last(Load.class).mode());
        assertEquals(List.of(0, 0, 1), teams(all[0]), "the last one who came goes over");
    }

    // --- catching ----------------------------------------------------------------------------------------------------

    private static List<Integer> caught(Client c) {
        return c.wire.messages.stream().filter(Caught.class::isInstance).map(m -> ((Caught) m).slot()).toList();
    }

    /** Side by side, 20 m from one to the next, except those who are at the same {@code metres}. */
    private void stand(Client[] all, double... metres) {
        for (int i = 0; i < metres.length; i++) {
            rooms.state(all[i].player, FramesTest.state(now - all[i].wire.last(Go.class).startAt(), 0, 0, metres[i], 0, 0, all[i].player.progress()));
        }
    }

    /** With the one who catches first. */
    private Client[] hunted(int size) {
        Client[] all = racing(size, "hunt");
        int it = all[0].wire.last(Load.class).it();
        Client first = all[it];
        List<Client> order = new ArrayList<>(List.of(all));
        order.remove(first);
        order.addFirst(first);
        return order.toArray(Client[]::new);
    }

    @Test
    void oneOfThemCatchesAndEverybodyKnowsWho() {
        Client[] all = racing(3, "hunt");
        int it = all[0].wire.last(Load.class).it();
        assertTrue(it >= 0 && it < 3);
        assertEquals(it, all[2].wire.last(Load.class).it());
        assertEquals(-1, racing(2)[0].wire.last(Load.class).it());
    }

    @Test
    void whoeverIsReachedIsCaughtAndCatchesToo() {
        Client[] all = hunted(4);
        pass(4_400);
        stand(all, 0, 3, 40, 80);
        assertEquals(List.of(), caught(all[3]), "not in the first seconds");
        stand(all, 0, 7, 40, 80);
        pass(200);
        stand(all, 0, 7, 40, 80);
        assertEquals(List.of(), caught(all[3]), "too far away");
        stand(all, 0, 3, 40, 80);
        assertEquals(List.of(all[1].slot()), caught(all[3]));
        assertEquals(all[0].slot(), all[3].wire.last(Caught.class).by());
        pass(1_000);
        stand(all, 0, 38, 40, 80);
        assertEquals(1, caught(all[3]).size(), "rests a little");
        pass(600);
        stand(all, 0, 38, 40, 80);
        assertEquals(List.of(all[1].slot(), all[2].slot()), caught(all[3]));
        assertEquals(all[1].slot(), all[3].wire.last(Caught.class).by());
        assertNull(all[0].wire.last(Result.class));
        pass(1_600);
        stand(all, 79, 38, 40, 80);
        Result result = all[3].wire.last(Result.class);
        assertNotNull(result, "nobody is left");
        assertEquals(List.of(all[0].slot(), all[1].slot(), all[3].slot(), all[2].slot()), result.rows().stream().map(Messages.Row::slot).toList());
        assertEquals(List.of(2, 1, 0, 0), result.rows().stream().map(Messages.Row::catches).toList());
        assertEquals(0, result.rows().getFirst().caught());
    }

    @Test
    void theNewestPlacesAreComparedAtTheSameMoment() {
        Client[] all = hunted(2);
        pass(6_000);
        long clock = now - all[0].wire.last(Go.class).startAt();
        // 20 m behind, but told 400 ms ago at 50 m/s.
        rooms.state(all[0].player, FramesTest.state(clock - 400, 0, 0, 0, 0, 50, 0));
        rooms.state(all[1].player, FramesTest.state(clock, 0, 0, 20, 0, 0, 0));
        assertEquals(1, caught(all[0]).size());
    }

    @Test
    void whoeverGetsHomeIsSafeAndTheCatcherHasNoFinish() {
        Client[] all = hunted(3);
        // All of them far from each other.
        for (int t = 0; t < 620; t++) {
            pass(100);
            for (int i = 0; i < 3; i++) {
                double progress = all[i].player.progress() + (i < 2 ? 2 : 1) / 600.0;
                rooms.state(all[i].player, FramesTest.state(0, 0, 0, i * 400, 0, 0, progress));
            }
        }
        finish(all[0]);
        assertNull(all[2].wire.last(Fin.class));
        finish(all[1]);
        assertNotNull(all[2].wire.last(Fin.class));
        stand(all, 500, 501, 900);
        assertEquals(List.of(), caught(all[2]));
        stand(all, 500, 501, 501);
        Result result = all[0].wire.last(Result.class);
        assertEquals(List.of(all[1].slot(), all[0].slot(), all[2].slot()), result.rows().stream().map(Messages.Row::slot).toList());
        assertNull(result.rows().getFirst().caught());
    }

    @Test
    void whoeverComesBackHearsWhoIsCaught() {
        Client[] all = hunted(3);
        pass(5_000);
        stand(all, 0, 3, 90);
        String key = all[2].key();
        all[2].drop();
        all[2].comeBack(key);
        assertEquals(List.of(all[1].slot()), caught(all[2]));
    }

    @Test
    void aCupOfCatchingCountsThePlaces() {
        Client[] all = group(2);
        rooms.choose(all[0].player, 1, 2, "hunt", false, 3);
        rooms.start(all[0].player);
        for (Client c : all) rooms.loaded(c.player, c.wire.last(Load.class).race());
        pass(Rooms.GO_LEAD + 5_000);
        stand(all, 0, 2);
        Result result = all[0].wire.last(Result.class);
        assertEquals(List.of(10, 8), result.cup().table().stream().map(Messages.Score::won).toList());
    }

    @Test
    void anItemIsHandedOnToTheOthersInTheRace() {
        Client[] all = racing(3, "items");
        int race = all[0].wire.last(Go.class).race();
        rooms.use(all[1].player, race, 2, 0, 120.5, -2);
        assertEquals(new Use(race, 1, 2, 0, 120.5, -2), all[0].wire.last(Use.class));
        assertEquals(new Use(race, 1, 2, 0, 120.5, -2), all[2].wire.last(Use.class));
        assertNull(all[1].wire.last(Use.class));
        rooms.use(all[2].player, race, 2, 2, 0, 0);
        assertEquals(new Use(race, 2, 2, -1, 0, 0), all[0].wire.last(Use.class), "nobody throws at themselves");
        pass(1_000);
        rooms.use(all[2].player, race, 2, 7, 0, 0);
        assertEquals(-1, all[0].wire.last(Use.class).to(), "nor at an empty seat");
    }

    @Test
    void itemsThatCannotBeAreDropped() {
        Client[] all = racing(2, "items");
        int race = all[0].wire.last(Go.class).race();
        rooms.use(all[1].player, race, 6, 0, 0, 0);
        rooms.use(all[1].player, race, -1, 0, 0, 0);
        rooms.use(all[1].player, race - 1, 1, 0, 0, 0);
        rooms.use(all[1].player, race, 1, 0, Double.NaN, 0);
        rooms.use(all[1].player, race, 1, 0, 0, 1e9);
        rooms.use(new Client("alone").player, race, 1, 0, 0, 0);
        assertNull(all[0].wire.last(Use.class));
        rooms.use(all[1].player, race, 1, 0, 5, 0);
        rooms.use(all[1].player, race, 1, 0, 6, 0);
        assertEquals(1, all[0].wire.messages.stream().filter(Use.class::isInstance).count(), "one at a time");
        Client[] plain = racing(2);
        rooms.use(plain[1].player, plain[0].wire.last(Go.class).race(), 1, 0, 0, 0);
        assertNull(plain[0].wire.last(Use.class));
    }

    // --- a cup -------------------------------------------------------------------------------------------------------

    /** One leg of it, started and driven until all but the last one, who does not get there, have finished in this order. */
    private void leg(Client... order) {
        rooms.start(order[0].room().host() == order[0].slot() ? order[0].player : Arrays.stream(order).filter(c -> c.slot() == c.room().host()).findFirst().orElseThrow().player);
        for (Client c : order) rooms.loaded(c.player, c.wire.last(Load.class).race());
        pass(Rooms.GO_LEAD);
        int laps = order[0].wire.last(Load.class).laps();
        double[] pace = new double[order.length];
        Arrays.fill(pace, 0, order.length - 1, 2);
        drive(order, 30_000L * laps + 100, pace);
        for (int i = 0; i < order.length - 1; i++) {
            finish(order[i]);
            pass(50);
        }
        pass(31_000);
    }

    private static List<Integer> points(Client c) {
        return c.room().seats().stream().map(Messages.SeatView::points).toList();
    }

    @Test
    void aCupAddsUpThePointsOfItsLegs() {
        Client[] all = group(3);
        rooms.choose(all[0].player, 1, 2, "race", false, 3);
        assertEquals(3, all[1].room().cup());
        assertEquals(0, all[1].room().leg());
        leg(all[1], all[0], all[2]);
        assertEquals(1, all[2].room().leg());
        assertEquals(List.of(8, 10, 0), points(all[2]), "nothing for whoever did not get there");
        Messages.Cup cup = all[2].wire.last(Result.class).cup();
        assertEquals(1, cup.leg());
        assertEquals(3, cup.legs());
        assertEquals(List.of(new Messages.Score(1, "P1", 10, 10), new Messages.Score(0, "P0", 8, 8), new Messages.Score(2, "P2", 0, 0)), cup.table());
        assertEquals(Rooms.RANDOM, all[2].room().map(), "every leg is somewhere else, unless the host says where");

        leg(all[2], all[0], all[1]);
        assertEquals(List.of(16, 10, 10), points(all[0]));
        assertEquals(List.of(0, 2, 1), all[0].wire.last(Result.class).cup().table().stream().map(Messages.Score::slot).toList(), "level on points: the last leg decides");

        leg(all[1], all[2], all[0]);
        cup = all[0].wire.last(Result.class).cup();
        assertEquals(3, cup.leg());
        assertEquals(List.of(new Messages.Score(1, "P1", 20, 10), new Messages.Score(2, "P2", 18, 8), new Messages.Score(0, "P0", 16, 0)), cup.table());
        assertEquals(0, all[0].room().leg(), "the next one can begin");
        assertEquals(3, all[0].room().cup());
        assertEquals(List.of(0, 0, 0), points(all[0]));
    }

    @Test
    void aSingleRaceHasNoPoints() {
        Client[] all = group(2);
        leg(all[0], all[1]);
        assertNull(all[0].wire.last(Result.class).cup());
        assertEquals(1, all[0].room().cup());
        assertEquals(0, all[0].room().leg());
        assertEquals(1, all[0].room().map());
        assertEquals(List.of(0, 0), points(all[0]));
    }

    @Test
    void anotherLengthMidwayStartsTheCupAnew() {
        Client[] all = group(2);
        rooms.choose(all[0].player, 1, 2, "race", false, 3);
        leg(all[0], all[1]);
        rooms.choose(all[0].player, 4, 1, "items", true, 3);
        assertEquals(List.of(10, 0), points(all[0]), "street, rules and weather may change from leg to leg");
        assertEquals(1, all[0].room().leg());
        rooms.choose(all[0].player, 4, 1, "items", true, 5);
        assertEquals(List.of(0, 0), points(all[0]));
        assertEquals(0, all[0].room().leg());
        rooms.choose(all[0].player, 4, 1, "items", true, 2);
        rooms.choose(all[0].player, 4, 1, "items", true, 6);
        rooms.choose(all[0].player, 4, 1, "items", true, 0);
        assertEquals(5, all[0].room().cup());
    }

    @Test
    void whoeverComesInMidwayBeginsWithNothingAndWhoeverLeavesTakesTheirPointsAlong() {
        Client[] all = group(3);
        rooms.choose(all[0].player, 1, 2, "race", false, 3);
        leg(all[1], all[0], all[2]);
        rooms.leave(all[1].player);
        Client late = new Client("late");
        rooms.join(late.player, all[0].code());
        assertEquals(1, late.slot());
        assertEquals(List.of(8, 0, 0), points(late));
        assertEquals(1, late.room().leg());
    }

    @Test
    void aSeatTakenOverDuringTheRaceGetsNothingForIt() {
        Client[] all = group(3);
        rooms.choose(all[0].player, 1, 2, "race", false, 3);
        rooms.start(all[0].player);
        for (Client c : all) rooms.loaded(c.player, c.wire.last(Load.class).race());
        pass(Rooms.GO_LEAD);
        drive(all, 60_100, 2, 2, 2);
        finish(all[1]);
        rooms.leave(all[1].player);
        Client late = new Client("late");
        rooms.join(late.player, all[0].code());
        pass(50);
        finish(all[0]);
        pass(50);
        finish(all[2]);
        assertEquals(List.of(8, 0, 6), points(late));
        assertEquals(List.of(0, 2, 1), all[0].wire.last(Result.class).cup().table().stream().map(Messages.Score::slot).toList());
    }

    @Test
    void aCupEndsWhenOnlyOneIsLeft() {
        Client[] all = group(2);
        rooms.choose(all[0].player, 1, 2, "race", false, 3);
        leg(all[0], all[1]);
        rooms.leave(all[1].player);
        assertEquals(0, all[0].room().leg());
        assertEquals(List.of(0), points(all[0]));
    }

    @Test
    void whoeverWasOutOfAKnockoutHasPointsForTheirPlace() {
        Client[] all = group(4);
        rooms.choose(all[0].player, 1, 2, "knock", false, 3);
        rooms.start(all[0].player);
        for (Client c : all) rooms.loaded(c.player, c.wire.last(Load.class).race());
        pass(Rooms.GO_LEAD);
        drive(all, 60_100, 2, 1.5, 1.6, 1);
        finish(all[0]);
        pass(31_000);
        assertEquals(List.of(10, 6, 0, 5), points(all[0]), "the third one was still on the way");
    }
}

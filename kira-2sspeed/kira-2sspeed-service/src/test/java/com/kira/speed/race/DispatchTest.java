package com.kira.speed.race;

import com.kira.speed.race.Messages.RideAsk;
import com.kira.speed.race.Messages.RideEnd;
import com.kira.speed.race.Messages.RideGo;
import com.kira.speed.race.Messages.RideGone;
import com.kira.speed.race.Messages.RideOffer;
import com.kira.speed.race.Messages.RideRate;
import com.kira.speed.race.Messages.RideSay;
import com.kira.speed.race.Messages.RideStep;
import org.junit.jupiter.api.Test;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

class DispatchTest {
    private static final int[] LOOK = {1, 2, 0, 0, 0, 0, 1};
    private long now = 1_000_000;
    private final Rooms rooms = new Rooms(() -> now, new Random(7));

    private final class Phone implements Outbound {
        final List<Object> messages = new ArrayList<>();
        final List<byte[]> snapshots = new ArrayList<>();
        final Player player = rooms.connect(this);

        Phone(String name) {
            rooms.hello(player, name, LOOK);
        }

        /** Drives a scooter on street 2. */
        Phone on() {
            rooms.rides().on(player, 2, 2);
            now += 10;
            return this;
        }

        Phone want() {
            rooms.rides().want(player, 2, 0, 3, 2);
            now += 10;
            return this;
        }

        void answer(boolean yes) {
            rooms.rides().answer(player, last(RideOffer.class).id(), yes);
        }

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
        }

        <T> T last(Class<T> type) {
            return messages.stream().filter(type::isInstance).map(type::cast).reduce((a, b) -> b).orElse(null);
        }

        <T> long count(Class<T> type) {
            return messages.stream().filter(type::isInstance).count();
        }
    }

    private void pass(long ms) {
        for (long end = now + ms; now < end; ) {
            now += 50;
            rooms.tick();
        }
    }

    private static byte[] state(float x) {
        ByteBuffer b = ByteBuffer.allocate(Frames.STATE_BYTES).order(ByteOrder.LITTLE_ENDIAN);
        b.put(0, (byte) 1).putFloat(4, 500).putFloat(8, x);
        return b.array();
    }

    /** A driver and a passenger who have found each other. */
    private Phone[] riding() {
        Phone driver = new Phone("Tèo").on();
        Phone guest = new Phone("Mận").want();
        driver.answer(true);
        return new Phone[]{driver, guest};
    }

    @Test
    void offersARideToTheDriverWhoHasWaitedLongest() {
        Phone first = new Phone("Một").on();
        Phone second = new Phone("Hai").on();
        Phone guest = new Phone("Mận").want();
        RideOffer offer = first.last(RideOffer.class);
        assertEquals("Mận", offer.name());
        assertEquals(List.of(1, 2, 0, 0, 0, 0, 1), offer.look());
        assertEquals(0, offer.from());
        assertEquals(3, offer.to());
        assertNull(second.last(RideOffer.class));
        assertNotNull(guest.last(RideAsk.class));
    }

    @Test
    void offersAWaitingPassengerToADriverWhoComesLater() {
        new Phone("Mận").want();
        assertNotNull(new Phone("Tèo").on().last(RideOffer.class));
    }

    @Test
    void asksOnlyDriversOnThatStreetWithThatKindOfVehicle() {
        Phone elsewhere = new Phone("Một");
        rooms.rides().on(elsewhere.player, 3, 2);
        Phone car = new Phone("Hai");
        rooms.rides().on(car.player, 2, 4);
        new Phone("Mận").want();
        assertNull(elsewhere.last(RideOffer.class));
        assertNull(car.last(RideOffer.class));
    }

    @Test
    void goesToTheNextOneAfterANoAndNeverBack() {
        Phone first = new Phone("Một").on();
        Phone second = new Phone("Hai").on();
        new Phone("Mận").want();
        first.answer(false);
        assertNotNull(second.last(RideOffer.class));
        second.answer(false);
        pass(1000);
        assertEquals(1, first.count(RideOffer.class));
        assertEquals(1, second.count(RideOffer.class));
    }

    @Test
    void takesSilenceForANo() {
        Phone first = new Phone("Một").on();
        Phone second = new Phone("Hai").on();
        new Phone("Mận").want();
        pass(Dispatch.THINK + 100);
        assertNotNull(first.last(RideGone.class));
        assertNotNull(second.last(RideOffer.class));
        first.answer(true);
        assertNull(first.last(RideGo.class));
    }

    @Test
    void bringsBothTogetherWithOneClock() {
        Phone[] two = riding();
        assertEquals(new RideGo("Mận", List.of(1, 2, 0, 0, 0, 0, 1), now), two[0].last(RideGo.class));
        assertEquals(new RideGo("Tèo", List.of(1, 2, 0, 0, 0, 0, 1), now), two[1].last(RideGo.class));
    }

    @Test
    void doesNotOfferASecondRideToABusyDriver() {
        Phone[] two = riding();
        new Phone("Ổi").want();
        assertEquals(1, two[0].count(RideOffer.class));
    }

    @Test
    void showsThePassengerWhereTheVehicleIs() {
        Phone[] two = riding();
        rooms.state(two[0].player, state(12));
        assertEquals(1, two[1].snapshots.size());
        assertEquals(12, ByteBuffer.wrap(two[1].snapshots.getFirst()).order(ByteOrder.LITTLE_ENDIAN).getFloat(4 + 8));
        rooms.state(two[0].player, state(Float.NaN));
        rooms.state(two[1].player, state(1));
        assertEquals(1, two[1].snapshots.size());
        assertEquals(0, two[0].snapshots.size());
    }

    @Test
    void stepsOneAfterTheOtherAndOnlyByTheDriver() {
        Phone[] two = riding();
        rooms.rides().step(two[0].player, 2);
        rooms.rides().step(two[1].player, 1);
        assertNull(two[1].last(RideStep.class));
        for (int n = 1; n <= 4; n++) {
            rooms.rides().step(two[0].player, n);
            assertEquals(new RideStep(n), two[1].last(RideStep.class));
        }
    }

    @Test
    void letsThePassengerGiveStarsOnceAndTheDriverGoOn() {
        Phone[] two = riding();
        for (int n = 1; n <= 4; n++) rooms.rides().step(two[0].player, n);
        rooms.rides().rate(two[1].player, 9);
        assertNull(two[0].last(RideRate.class));
        rooms.rides().rate(two[1].player, 4);
        rooms.rides().rate(two[1].player, 1);
        assertEquals(new RideRate(4), two[0].last(RideRate.class));

        new Phone("Ổi").want();
        assertNull(two[0].messages.stream().filter(m -> m instanceof RideOffer o && o.name().equals("Ổi")).findAny().orElse(null));
        two[0].on();
        assertEquals("Ổi", two[0].last(RideOffer.class).name());
    }

    @Test
    void keepsStarsForADriverWhoIsAlreadyWaitingAgain() {
        Phone[] two = riding();
        for (int n = 1; n <= 4; n++) rooms.rides().step(two[0].player, n);
        two[0].on();
        rooms.rides().rate(two[1].player, 5);
        assertEquals(new RideRate(5), two[0].last(RideRate.class));
        assertNull(two[0].last(RideEnd.class));
    }

    @Test
    void passesWordsBetweenTheTwoOnceASecond() {
        Phone[] two = riding();
        rooms.rides().say(two[1].player, 8);
        rooms.rides().say(two[1].player, 9);
        assertEquals(new RideSay(8), two[0].last(RideSay.class));
        rooms.rides().say(two[0].player, 1);
        assertEquals(new RideSay(1), two[1].last(RideSay.class));
        now += 1000;
        rooms.rides().say(two[1].player, 10);
        rooms.rides().say(two[1].player, -1);
        assertEquals(new RideSay(8), two[0].last(RideSay.class));
    }

    @Test
    void tellsTheOtherOneWhenSomebodyLeaves() {
        Phone[] two = riding();
        rooms.rides().off(two[1].player);
        assertNotNull(two[0].last(RideEnd.class));
        Phone[] more = riding();
        rooms.disconnect(more[0].player);
        assertNotNull(more[1].last(RideEnd.class));
    }

    @Test
    void withdrawsAnOfferWhenThePassengerGivesUp() {
        Phone driver = new Phone("Tèo").on();
        Phone guest = new Phone("Mận").want();
        rooms.rides().off(guest.player);
        assertEquals(driver.last(RideOffer.class).id(), driver.last(RideGone.class).id());
        driver.answer(true);
        assertNull(driver.last(RideGo.class));
        new Phone("Ổi").want();
        assertEquals("Ổi", driver.last(RideOffer.class).name());
    }

    @Test
    void asksTheNextOneWhenTheAskedDriverLeaves() {
        Phone first = new Phone("Một").on();
        Phone second = new Phone("Hai").on();
        new Phone("Mận").want();
        rooms.disconnect(first.player);
        assertNotNull(second.last(RideOffer.class));
    }

    @Test
    void refusesNonsense() {
        Phone nobody = new Phone("Tèo");
        rooms.rides().on(nobody.player, 99, 2);
        rooms.rides().want(nobody.player, 2, 1, 1, 2);
        rooms.rides().want(nobody.player, 2, -1, 1, 2);
        rooms.rides().want(nobody.player, 2, 0, 1, 3);
        rooms.rides().answer(nobody.player, 1, true);
        rooms.rides().step(nobody.player, 1);
        rooms.rides().rate(nobody.player, 5);
        rooms.rides().say(nobody.player, 1);
        assertNull(new Phone("Hai").on().last(RideOffer.class));
        Player stranger = rooms.connect(nobody);
        rooms.rides().want(stranger, 2, 0, 1, 2);
        assertNull(new Phone("Ba").on().last(RideOffer.class));
    }

    @Test
    void isNotInARoomAtTheSameTime() {
        Phone driver = new Phone("Tèo");
        rooms.create(driver.player, 0, 2, "race", false, 1);
        driver.on();
        assertEquals(0, rooms.size());
        rooms.create(driver.player, 0, 2, "race", false, 1);
        new Phone("Mận").want();
        assertNull(driver.last(RideOffer.class));
    }
}

package com.kira.speed.race;

import com.kira.speed.race.Messages.RideAsk;
import com.kira.speed.race.Messages.RideEnd;
import com.kira.speed.race.Messages.RideGo;
import com.kira.speed.race.Messages.RideGone;
import com.kira.speed.race.Messages.RideOffer;
import com.kira.speed.race.Messages.RideRate;
import com.kira.speed.race.Messages.RideSay;
import com.kira.speed.race.Messages.RideStep;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.LongSupplier;

/**
 * Brings passengers and drivers together. Nothing is kept once somebody has left: whoever is alone rides with the
 * computer, and that is up to their own machine. On the game loop only, like {@link Rooms}.
 */
public final class Dispatch {
    /** What a driver has to think it over: the 15 s they see, and the way there and back. */
    static final long THINK = 17_000;
    /** More than any street has. */
    private static final int PLACES = 16;
    private static final int DONE = 4;
    private static final long SAY = 900;
    /** Eight faces, faster, slower. */
    private static final int WORDS = 10;

    /** What a player does here. */
    static final class Rider {
        final Player player;
        final boolean drives;
        final int map;
        final int wheels;
        int from;
        int to;
        /** Drivers who do not want this passenger. */
        final Set<Player> refused = new HashSet<>();
        /** The driver and the passenger who are being asked about each other, or who ride together. */
        Rider other;
        /** Of the offer; 0 for none. */
        int offer;
        long until;
        boolean together;
        int step;

        Rider(Player player, boolean drives, int map, int wheels) {
            this.player = player;
            this.drives = drives;
            this.map = map;
            this.wheels = wheels;
        }

        boolean free() {
            return other == null && step == 0;
        }
    }

    private final Rooms rooms;
    private final LongSupplier clock;
    /** Whoever has waited longest comes first. */
    private final List<Rider> drivers = new ArrayList<>();
    private final List<Rider> guests = new ArrayList<>();
    private int offers;

    Dispatch(Rooms rooms, LongSupplier clock) {
        this.rooms = rooms;
        this.clock = clock;
    }

    /** Ready for passengers on this street. */
    public void on(Player p, int map, int wheels) {
        Rider before = p.rider;
        if (invalid(p, map, wheels) || before != null && before.drives && before.together && before.step < DONE) return;
        rooms.leave(p);
        Player owes = before != null && before.drives && before.step == DONE ? before.other.player : null;
        if (owes == null) off(p);
        Rider driver = p.rider = new Rider(p, true, map, wheels);
        // The last passenger may still be thinking about the stars.
        if (owes != null && owes.rider != null) owes.rider.other = driver;
        drivers.add(driver);
        match();
    }

    /** Wants to be driven from one place to another. */
    public void want(Player p, int map, int from, int to, int wheels) {
        if (invalid(p, map, wheels) || from < 0 || to < 0 || from >= PLACES || to >= PLACES || from == to) return;
        rooms.leave(p);
        off(p);
        Rider guest = p.rider = new Rider(p, false, map, wheels);
        guest.from = from;
        guest.to = to;
        guests.add(guest);
        match();
    }

    private static boolean invalid(Player p, int map, int wheels) {
        return p.name == null || !Streets.has(map) || wheels != 2 && wheels != 4;
    }

    private void match() {
        for (Rider guest : guests) {
            if (!guest.free()) continue;
            for (Rider driver : drivers) {
                if (!driver.free() || driver.map != guest.map || driver.wheels != guest.wheels || guest.refused.contains(driver.player)) continue;
                driver.other = guest;
                guest.other = driver;
                driver.offer = ++offers;
                driver.until = clock.getAsLong() + THINK;
                driver.player.out.send(new RideOffer(driver.offer, guest.player.name, guest.player.look, guest.from, guest.to));
                guest.player.out.send(new RideAsk());
                break;
            }
        }
    }

    /** The driver takes the ride they were offered, or does not. */
    public void answer(Player p, int offer, boolean yes) {
        Rider driver = p.rider;
        if (driver == null || driver.together || driver.offer == 0 || driver.offer != offer) return;
        Rider guest = driver.other;
        if (!yes) {
            refuse(driver);
            match();
            return;
        }
        driver.offer = 0;
        driver.together = guest.together = true;
        drivers.remove(driver);
        guests.remove(guest);
        long now = clock.getAsLong();
        driver.player.out.send(new RideGo(guest.player.name, guest.player.look, now));
        guest.player.out.send(new RideGo(driver.player.name, driver.player.look, now));
    }

    private void refuse(Rider driver) {
        Rider guest = driver.other;
        guest.refused.add(driver.player);
        driver.offer = 0;
        driver.other = guest.other = null;
        // Whoever has just said no goes to the end of the line.
        drivers.remove(driver);
        drivers.add(driver);
    }

    /** 1 stands at the pick-up, 2 drives off, 3 has arrived, 4 has been left. */
    public void step(Player p, int n) {
        Rider driver = p.rider;
        if (driver == null || !driver.drives || !driver.together || n != driver.step + 1 || n > DONE) return;
        Rider guest = driver.other;
        driver.step = guest.step = n;
        guest.player.out.send(new RideStep(n));
    }

    public void say(Player p, int n) {
        Rider r = p.rider;
        long now = clock.getAsLong();
        if (r == null || !r.together || n < 0 || n >= WORDS || now - p.saidAt < SAY) return;
        p.saidAt = now;
        r.other.player.out.send(new RideSay(n));
    }

    /** What the passenger thinks of it; with that they are gone. */
    public void rate(Player p, int stars) {
        Rider guest = p.rider;
        if (guest == null || guest.drives || guest.step != DONE || stars < 1 || stars > 5) return;
        guest.other.player.out.send(new RideRate(stars));
        off(p);
    }

    void state(Player p, byte[] frame) {
        Rider driver = p.rider;
        if (driver == null || !driver.drives || !driver.together || driver.step >= DONE || !Frames.plausible(frame)) return;
        driver.other.player.out.snapshot(Frames.snapshot(new int[]{0}, new byte[][]{frame}, 1));
    }

    /** Out of all of this. */
    public void off(Player p) {
        Rider r = p.rider;
        if (r == null) return;
        p.rider = null;
        drivers.remove(r);
        guests.remove(r);
        Rider other = r.other;
        if (other == null || other.player.rider != other) return;
        if (r.step == DONE) {
            // Everybody has been paid: this is not worth a word. A driver keeps what they have, a passenger may go.
            if (r.drives) other.player.rider = null;
            return;
        }
        if (r.together) {
            other.player.rider = null;
            other.player.out.send(new RideEnd());
            return;
        }
        other.other = null;
        if (other.drives) {
            other.player.out.send(new RideGone(other.offer));
            other.offer = 0;
        }
        match();
    }

    void tick() {
        long now = clock.getAsLong();
        boolean late = false;
        for (Rider driver : List.copyOf(drivers)) {
            if (driver.offer == 0 || now < driver.until) continue;
            driver.player.out.send(new RideGone(driver.offer));
            refuse(driver);
            late = true;
        }
        if (late) match();
    }
}

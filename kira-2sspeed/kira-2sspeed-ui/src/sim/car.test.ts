import { describe, expect, it } from 'vitest';
import { Car, EV, noInput, type CarSpec, type Input } from './car';
import { Driver } from './driver.testkit';
import { MAPS } from './maps';
import { rng, wrapAngle } from './math';
import { buildTrack, type MapDef } from './track';

const DT = 1 / 120;
const base: CarSpec = { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 };
const def = (over: Partial<MapDef>): MapDef => ({ ...MAPS[0], id: 'thu', widths: [[0, 20]], heights: [[0, 0]], pads: [], ...over });
/** Wide open: room to slide without meeting a wall. */
const open = buildTrack(def({ widths: [[0, 500]], path: '* L90@300 * L90@300 3000 L90@300 3000 L90@300' }));
const street = buildTrack(def({ widths: [[0, 22]], path: '* L90@60 * L90@60 900 L90@60 300 L90@60' }));

const keys = (over: Partial<Input> = {}): Input => ({ ...noInput(), ...over });

function run(car: Car, seconds: number, input: Input, each?: (t: number) => void, from = 5000): number {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    car.step(DT, input, from + i * DT * 1000);
    each?.((i + 1) * DT);
  }
  return from + steps * DT * 1000;
}

/** A car already rolling at top speed on the open field, with ↑ held. */
function rolling(track = open, s = 200): Car {
  const car = new Car(track, base);
  car.place(s, 0);
  run(car, 9, keys({ gas: true }));
  return car;
}

describe('straight line', () => {
  it('reaches 90 % of top speed in 3 to 7 s and never passes it by itself', () => {
    const car = new Car(open, base);
    car.place(100, 0);
    let at90 = 0;
    let top = 0;
    run(car, 12, keys({ gas: true }), (t) => {
      if (!at90 && car.speed >= 0.9 * base.vMax) at90 = t;
      top = Math.max(top, car.speed);
    });
    expect(at90).toBeGreaterThan(3);
    expect(at90).toBeLessThan(7);
    expect(top).toBeLessThanOrEqual(1.01 * base.vMax);
    expect(top).toBeGreaterThan(0.97 * base.vMax);
  });

  it('brakes to a stop, then reverses slowly', () => {
    const car = rolling();
    let stopped = 0;
    run(car, 4, keys({ brake: true }), (t) => {
      if (!stopped && car.speed <= 0) stopped = t;
    });
    expect(stopped).toBeGreaterThan(0.8);
    expect(stopped).toBeLessThan(2.5);
    expect(car.speed).toBeLessThan(-5);
    expect(car.speed).toBeGreaterThanOrEqual(-13);
  });
});

describe('N2O', () => {
  it('adds at least a quarter of top speed, then fades', () => {
    const car = rolling();
    car.bottles = 1;
    let quick = false;
    run(car, 1.5, keys({ gas: true, nitro: true }), () => { quick ||= car.speed > 1.25 * base.vMax; });
    expect(quick).toBe(true);
    expect(car.bottles).toBe(0);
    while (car.nitroT > 0) run(car, DT, keys({ gas: true }));
    run(car, 3, keys({ gas: true }));
    expect(car.speed).toBeLessThan(1.03 * base.vMax);
  });

  it('needs a bottle and a fresh press', () => {
    const car = rolling();
    run(car, 0.2, keys({ gas: true, nitro: true }));
    expect(car.nitroT).toBe(0);
    car.bottles = 1; // key still held from before
    run(car, 0.2, keys({ gas: true, nitro: true }));
    expect(car.bottles).toBe(1);
  });

  it('never holds more than two bottles', () => {
    const car = rolling();
    for (let i = 0; i < 40; i++) {
      run(car, 0.7, keys({ gas: true, left: true, drift: true }));
      run(car, 1.2, keys({ gas: true }));
    }
    expect(car.bottles).toBe(2);
    expect(car.gauge).toBeLessThanOrEqual(1);
  });
});

describe('drift', () => {
  const turned = (drift: boolean): number => {
    const car = rolling();
    let total = 0;
    let last = car.dir;
    run(car, 1, keys({ gas: true, left: true, drift }), () => {
      total += wrapAngle(car.dir - last);
      last = car.dir;
    });
    return total;
  };

  it('turns much tighter than grip steering', () => {
    expect(turned(false)).toBeGreaterThan(0.6);
    expect(turned(true) / turned(false)).toBeGreaterThan(1.4);
  });

  it('turns the way the arrow says, on both sides', () => {
    const right = rolling();
    const from = right.dir;
    run(right, 0.8, keys({ gas: true, right: true, drift: true }));
    expect(wrapAngle(right.dir - from)).toBeLessThan(-0.5);
    expect(right.slip).toBeLessThan(-0.3);
  });

  it('costs speed and fills the gauge', () => {
    const car = rolling();
    const before = car.speed;
    run(car, 1.2, keys({ gas: true, left: true, drift: true }));
    const lost = 1 - car.speed / before;
    expect(lost).toBeGreaterThan(0.08);
    expect(lost).toBeLessThan(0.4);
    expect(car.gauge + car.bottles).toBeGreaterThan(0.2);
  });

  it('needs speed and a direction', () => {
    const slow = new Car(open, base);
    slow.place(100, 0);
    run(slow, 0.5, keys({ gas: true }));
    run(slow, 0.2, keys({ gas: true, left: true, drift: true }));
    expect(slow.drifting).toBe(false);
    const straight = rolling();
    run(straight, 0.3, keys({ gas: true, drift: true }));
    expect(straight.drifting).toBe(false);
  });

  /** Degrees turned after ⇧ was held for `shift` seconds and the arrow for `arrow`, and when the slide was over. */
  const slide = (shift: number, arrow: number): { turned: number; over: number } => {
    const car = rolling();
    const from = car.dir;
    let over = 0;
    run(car, shift, keys({ gas: true, left: true, drift: true }));
    run(car, arrow - shift, keys({ gas: true, left: true }), (t) => { if (car.drifting) over = t; });
    run(car, 1.2, keys({ gas: true }), (t) => { if (car.drifting) over = arrow - shift + t; });
    return { turned: (wrapAngle(car.dir - from) * 180) / Math.PI, over };
  };

  it('a tap only tips the car into the bend, it does not throw it across the road', () => {
    expect(slide(0.1, 0.1).turned).toBeLessThan(22);
    expect(slide(0.1, 0.5).turned).toBeLessThan(45);
    expect(slide(0.3, 0.3).turned).toBeLessThan(40);
    expect(slide(0.5, 0.5).turned).toBeLessThan(62);
  });

  it('throws the tail out first, the car follows a moment later', () => {
    const car = rolling();
    const from = car.dir;
    run(car, 0.15, keys({ gas: true, left: true, drift: true }));
    expect(car.slip).toBeGreaterThan(0.35);
    expect(wrapAngle(car.dir - from)).toBeLessThan(0.1);
  });

  it('slides on after ⇧ is let go, for as long as the arrow is held, but not for ever', () => {
    for (const shift of [0.2, 0.5, 1]) {
      const { over } = slide(shift, shift + 2.5);
      expect(over, `held for ${shift} s`).toBeGreaterThan(0.6);
      expect(over, `held for ${shift} s`).toBeLessThan(1.8);
    }
  });

  it('sliding on turns the car hardly more than steering does', () => {
    const steered = rolling();
    const from = steered.dir;
    run(steered, 1.2, keys({ gas: true, left: true }));
    run(steered, 1.2, keys({ gas: true }));
    expect(slide(0.15, 1.2).turned).toBeLessThan((wrapAngle(steered.dir - from) * 180 * 1.35) / Math.PI);
  });

  it('is pulled straight at once by the opposite arrow, and eases out without any', () => {
    const out = (over: Partial<Input>): number => {
      const car = rolling();
      run(car, 0.6, keys({ gas: true, left: true, drift: true }));
      let t = 0;
      for (; t < 3 && car.drifting; t += DT) run(car, DT, keys({ gas: true, ...over }));
      expect(car.slip).toBeLessThan(0.15);
      return t;
    };
    expect(out({ right: true })).toBeLessThan(0.25);
    expect(out({})).toBeGreaterThan(0.3);
    expect(out({})).toBeLessThan(0.7);
  });

  it('is thrown out again by another ⇧ on the way', () => {
    const car = rolling();
    run(car, 0.3, keys({ gas: true, left: true, drift: true }));
    run(car, 0.5, keys({ gas: true, left: true }));
    const { slip } = car;
    run(car, 0.12, keys({ gas: true, left: true, drift: true }));
    expect(car.slip).toBeGreaterThan(slip + 0.12);
  });

  it('is shallower or deeper as the arrow says', () => {
    const after = (over: Partial<Input>): number => {
      const car = rolling();
      run(car, 0.5, keys({ gas: true, left: true, drift: true }));
      run(car, 0.6, keys({ gas: true, drift: true, ...over }));
      return car.slip;
    };
    expect(after({ left: true })).toBeGreaterThan(after({}) + 0.2);
    expect(after({ right: true, drift: false })).toBeLessThan(0.1);
  });

  it('slides as well with a wheel on the screen turned half way', () => {
    const car = rolling();
    run(car, 0.6, keys({ gas: true, turn: 0.5, drift: true }));
    expect(car.driftSide).toBe(1);
    expect(car.slip).toBeGreaterThan(0.25);
  });

  it('ends by itself once the keys are released', () => {
    const car = rolling();
    run(car, 0.8, keys({ gas: true, left: true, drift: true }));
    expect(car.drifting).toBe(true);
    run(car, 1.5, keys({ gas: true }));
    expect(car.drifting).toBe(false);
    expect(Math.abs(car.slip)).toBeLessThan(0.05);
  });
});

describe('mini boost', () => {
  /** Drifts, lets the car straighten, and stops right after the drift ended. */
  const drifted = (seconds: number): Car => {
    const car = rolling();
    run(car, seconds, keys({ gas: true, left: true, drift: true }));
    for (let i = 0; i < 400 && car.drifting; i++) run(car, DT, keys({}));
    expect(car.drifting).toBe(false);
    return car;
  };

  it('rewards W right after a real drift, whatever the throttle does', () => {
    const car = drifted(0.7);
    const before = car.speed;
    run(car, 0.2, keys({ gas: true }));
    run(car, 0.2, keys({ gas: true, mini: true }));
    expect(car.events & EV.MINI).toBeTruthy();
    expect(car.speed).toBeGreaterThan(before);
  });

  it('is not for the throttle', () => {
    const car = drifted(0.7);
    run(car, 0.2, keys({ gas: true }));
    expect(car.events & EV.MINI).toBeFalsy();
    expect(car.miniWindow).toBeGreaterThan(0);
  });

  it('pulls the nose straight out of the slide once ⇧ is let go', () => {
    const car = rolling();
    run(car, 0.6, keys({ gas: true, left: true, drift: true }));
    run(car, 0.05, keys({ gas: true }));
    expect(car.drifting).toBe(true);
    run(car, 0.22, keys({ gas: true, mini: true }));
    expect(car.drifting).toBe(false);
    expect(car.events & EV.MINI).toBeTruthy();
    expect(Math.abs(car.slip)).toBeLessThan(0.15);
  });

  it('is offered from the moment ⇧ is let go, never to thumbs', () => {
    const car = rolling();
    run(car, 0.6, keys({ gas: true, left: true, drift: true }));
    expect(car.offers).toBe(false);
    run(car, 0.05, keys({ gas: true }));
    expect(car.offers).toBe(true);
    car.autoMini = true;
    expect(car.offers).toBe(false);
  });

  it('comes twice when a short drift follows the first one, not three times', () => {
    const car = drifted(0.7);
    run(car, 0.1, keys({ gas: true, mini: true }));
    const flick = (side: Partial<Input>): boolean => {
      car.events = 0;
      run(car, 0.12, keys({ gas: true, drift: true, ...side }));
      for (let i = 0; i < 200 && car.drifting; i++) run(car, DT, keys({ gas: true }));
      run(car, 0.1, keys({ gas: true, mini: true }));
      return (car.events & EV.MINI) !== 0;
    };
    expect(flick({ right: true })).toBe(true);
    expect(car.events & EV.TWICE).toBeTruthy();
    expect(flick({ left: true })).toBe(false);
  });

  it('is a full one again after a real drift, however soon it follows', () => {
    const car = drifted(0.7);
    run(car, 0.1, keys({ gas: true, mini: true }));
    for (let n = 0; n < 2; n++) {
      car.events = 0;
      run(car, 0.6, keys({ gas: true, right: n === 0, left: n === 1, drift: true }));
      run(car, 0.3, keys({ gas: true, mini: true }));
      expect(car.events & EV.MINI, `drift ${n + 2}`).toBeTruthy();
      expect(car.events & EV.TWICE).toBeFalsy();
      expect(car.boostT).toBeGreaterThan(0.3);
    }
  });

  it('asked for in a slide is forgotten when ⇧ throws the tail out again', () => {
    const car = rolling();
    run(car, 0.6, keys({ gas: true, left: true, drift: true }));
    run(car, 0.03, keys({ gas: true, left: true, mini: true }));
    run(car, 0.4, keys({ gas: true, left: true, drift: true }));
    run(car, 0.2, keys({ gas: true, left: true }));
    expect(car.drifting).toBe(true);
    expect(car.events & EV.MINI).toBeFalsy();
  });

  it('is lost when W comes late or was never released', () => {
    const late = drifted(0.7);
    run(late, 0.6, keys({}));
    run(late, 0.2, keys({ gas: true, mini: true }));
    expect(late.events & EV.MINI).toBeFalsy();
    const held = rolling();
    run(held, 0.7, keys({ gas: true, left: true, drift: true, mini: true }));
    run(held, 1.5, keys({ gas: true, mini: true }));
    expect(held.events & EV.MINI).toBeFalsy();
  });

  it('is not given for a twitch', () => {
    const car = drifted(0.05);
    run(car, 0.2, keys({ gas: true, mini: true }));
    expect(car.events & EV.MINI).toBeFalsy();
  });

  it('fires by itself for touch players', () => {
    const car = rolling();
    car.autoMini = true;
    run(car, 0.7, keys({ gas: true, left: true, drift: true }));
    run(car, 1.5, keys({ gas: true }));
    expect(car.events & EV.MINI).toBeTruthy();
  });
});

describe('start', () => {
  const press = (at: number): Car => {
    const car = new Car(open, base);
    car.place(100, 0);
    for (let ms = -3000; ms < 1500; ms += DT * 1000) car.step(DT, keys({ gas: ms >= at }), ms);
    return car;
  };

  it('holds the car until GO', () => {
    const car = new Car(open, base);
    car.place(100, 0);
    run(car, 2, keys({ gas: true, left: true }), undefined, -3000);
    expect(car.speed).toBe(0);
  });

  it('gives a boost for ↑ on the beat only', () => {
    for (const at of [-140, 0, 280]) expect(press(at).events & EV.START, `at ${at}`).toBeTruthy();
    for (const at of [-2900, -400, 400]) expect(press(at).events & EV.START, `at ${at}`).toBeFalsy();
    expect(press(0).speed).toBeGreaterThan(press(-2900).speed + 3);
  });
});

describe('walls and reset', () => {
  const into = (angle: number): Car => {
    const car = rolling(street, 100);
    car.yaw += angle;
    car.dir += angle;
    run(car, 1.3, keys({ gas: true }));
    return car;
  };

  it('keeps the car on the road; a head-on hit costs more than a graze', () => {
    const graze = into(0.2);
    const hard = into(1.3);
    for (const car of [graze, hard]) {
      expect(Math.abs(car.d)).toBeLessThanOrEqual(street.hw[0] - 1);
      expect(car.events & EV.WALL).toBeTruthy();
    }
    expect(graze.speed).toBeGreaterThan(0.7 * base.vMax);
    expect(hard.speed).toBeLessThan(0.5 * base.vMax);
  });

  it('R puts the car back on the centre line, facing forward, keeping its progress', () => {
    const car = into(1.3);
    const before = car.progress;
    run(car, 1, keys({ reset: true }));
    expect(Math.abs(car.d)).toBeLessThan(0.5);
    expect(car.progress).toBeCloseTo(before, 1);
    expect(Math.abs(wrapAngle(car.yaw - Math.atan2(street.tx[car.i], street.tz[car.i])))).toBeLessThan(0.05);
    expect(car.events & EV.RESET).toBeTruthy();
  });
});

describe('being set down', () => {
  it('works on every metre of a lap, the last one before the line included', () => {
    const car = new Car(street, base);
    for (const s of [street.length - 1.5, street.length - 0.3, street.length - 0.01, 0, 0.4]) {
      car.place(s - street.start, 0);
      const off = Math.abs(car.s - s);
      expect(Math.min(off, street.length - off), String(s)).toBeLessThan(0.1);
      expect(Math.abs(car.d)).toBeLessThan(0.1);
    }
  });
});

describe('progress', () => {
  it('starts below zero on the grid and grows by one per lap', () => {
    const car = new Car(street, base);
    car.place(-20, 3);
    expect(car.progress).toBeCloseTo(-20 / street.length, 4);
    expect(car.s).toBeCloseTo(street.length - 20, 1);
    const driver = new Driver(street, false);
    for (let i = 0; i < 120 * 90 && car.progress < 1; i++) car.step(DT, driver.drive(DT, car), 1000);
    expect(car.progress).toBeGreaterThanOrEqual(1);
    expect(car.s).toBeLessThan(5);
  });
});

describe('a road with two ends', () => {
  const way = buildTrack(def({ open: true, widths: [[0, 24]], path: '400 L60@80 500 R60@80 600' }));

  it('is driven once: 0 at the start line, 1 at the finish', () => {
    const car = new Car(way, base);
    car.place(-5, 2);
    expect(car.progress).toBeCloseTo(-5 / way.span, 6);
    expect(car.s).toBeCloseTo(way.start - 5, 3);
    const driver = new Driver(way, false);
    let t = 0;
    for (; t < 120 && car.progress < 1; t += DT) car.step(DT, driver.drive(DT, car), 5000 + t * 1000);
    expect(car.progress).toBeGreaterThanOrEqual(1);
    expect(car.s).toBeCloseTo(way.start + way.span, -1);
    expect(t).toBeLessThan(60);
  });

  it('ends in a wall on both sides, and the way back stays open', () => {
    const car = new Car(way, base);
    car.place(-5, 2);
    run(car, 20, keys({ brake: true }));
    expect(car.s).toBeGreaterThan(1);
    expect(car.s).toBeLessThan(5);
    expect(car.speed).toBe(0);
    expect(car.progress).toBeCloseTo((car.s - way.start) / way.span, 3);
    run(car, 4, keys({ gas: true }));
    expect(car.s).toBeGreaterThan(way.start);

    const far = new Car(way, base);
    far.place(way.span + 60, 0);
    run(far, 12, keys({ gas: true, nitro: true }));
    expect(far.s).toBeLessThan(way.length - 1);
    expect(far.s).toBeGreaterThan(way.length - 6);
    expect(Math.abs(far.speed)).toBeLessThan(3);
    expect(far.progress).toBeCloseTo((far.s - way.start) / way.span, 3);
  });

  it('R puts the car back where it was', () => {
    const car = new Car(way, base);
    car.place(300, 5);
    run(car, 1, keys({ reset: true }));
    expect(car.s).toBeCloseTo(way.start + 300, 0);
    expect(car.progress).toBeCloseTo(300 / way.span, 3);
  });
});

describe('a scooter', () => {
  it('may brush along the wall where a car would scrape it', () => {
    const reach = (girth?: number): number => {
      const car = new Car(street, base);
      if (girth) car.girth = girth;
      car.place(20, 3);
      car.yaw -= 0.3;
      car.dir -= 0.3;
      let most = 0;
      for (let i = 0; i < 120 * 6; i++) {
        car.step(DT, { ...noInput(), gas: true }, 5000 + i);
        most = Math.max(most, Math.abs(car.d));
      }
      return most;
    };
    expect(reach(0.6) - reach()).toBeCloseTo(0.55, 2);
  });
});

describe('a steering wheel', () => {
  const turned = (over: Partial<Input>): number => {
    const car = new Car(open, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
    car.place(400, 0);
    for (let i = 0; i < 90; i++) car.step(1 / 60, { ...noInput(), gas: true }, 5000 + i);
    const yaw = car.yaw;
    for (let i = 0; i < 60; i++) car.step(1 / 60, { ...noInput(), gas: true, ...over }, 5000 + i);
    return car.yaw - yaw;
  };

  it('turned halfway turns the car about half as much as a key, and to the same side', () => {
    const key = turned({ left: true });
    expect(key).toBeGreaterThan(0.3);
    expect(turned({ turn: 1 })).toBeCloseTo(key, 5);
    expect(turned({ turn: 0.5 }) / key).toBeGreaterThan(0.35);
    expect(turned({ turn: 0.5 }) / key).toBeLessThan(0.75);
    expect(turned({ turn: -1 })).toBeCloseTo(turned({ right: true }), 5);
  });

  it('cannot be turned further than it goes', () => {
    expect(turned({ turn: 5 })).toBeCloseTo(turned({ turn: 1 }), 5);
    expect(turned({ turn: 1, left: true })).toBeCloseTo(turned({ turn: 1 }), 5);
  });
});

describe('in the rain', () => {
  const both = <T>(what: (car: Car) => T): [T, T] => [false, true].map((wet) => {
    const car = rolling();
    car.wet = wet;
    return what(car);
  }) as [T, T];

  it('turns about 15 % less', () => {
    const [dry, wet] = both((car) => car.gripTurn(40));
    expect(wet / dry).toBeCloseTo(0.85);
  });

  it('needs about a fifth more to stop', () => {
    const [dry, wet] = both((car) => {
      let t = 0;
      for (; car.speed > 0; t += DT) car.step(DT, keys({ brake: true }), 20_000);
      return t;
    });
    expect(wet / dry).toBeGreaterThan(1.15);
    expect(wet / dry).toBeLessThan(1.3);
  });

  it('slides on for longer when a drift is let go', () => {
    const [dry, wet] = both((car) => {
      run(car, 1, keys({ gas: true, left: true, drift: true }));
      let t = 0;
      for (; car.drifting && t < 5; t += DT) car.step(DT, keys({ gas: true }), 20_000);
      return t;
    });
    expect(wet).toBeGreaterThan(dry * 1.1);
    expect(wet).toBeLessThan(dry * 2);
  });

  it('goes as fast on a straight', () => {
    const [dry, wet] = both((car) => {
      run(car, 5, keys({ gas: true }));
      return car.speed;
    });
    expect(wet).toBeCloseTo(dry);
  });
});

describe.each(MAPS.map((m) => [m.id, m] as const))('on %s', (_id, map) => {
  const track = buildTrack(map);
  const lap = (drifts: boolean, wet = false): { ms: number; car: Car; walls: number; bottles: number } => {
    const car = new Car(track, base);
    car.place(-20, 0);
    car.wet = wet;
    const driver = new Driver(track, drifts);
    let walls = 0;
    let bottles = 0;
    let ms = 0;
    for (; ms < 200_000 && car.progress < 1; ms += DT * 1000) {
      car.step(DT, driver.drive(DT, car), 5000 + ms);
      if (car.events & EV.WALL) walls++;
      if (car.events & EV.BOTTLE) bottles++;
      car.events = 0;
    }
    return { ms, car, walls, bottles };
  };

  it('a human-like driver finishes a lap, and drifting pays off', () => {
    const plain = lap(false);
    const drift = lap(true);
    expect(plain.car.progress).toBeGreaterThanOrEqual(1);
    expect(drift.car.progress).toBeGreaterThanOrEqual(1);
    if (map.level >= 4) expect(drift.ms).toBeLessThan(plain.ms);
  });

  // Longer slides fill more bottles, so where the bends are easy rain is no loss.
  it('can be driven in the rain', () => {
    const dry = lap(true);
    const wet = lap(true, true);
    expect(wet.car.progress).toBeGreaterThanOrEqual(1);
    expect(wet.ms).toBeGreaterThan(dry.ms * 0.97);
    expect(wet.ms).toBeLessThan(dry.ms * 1.35);
  });

  it('survives five minutes of random keys', () => {
    const car = new Car(track, base);
    car.place(-20, 0);
    const random = rng(7);
    let input = keys();
    for (let i = 0; i < 120 * 300; i++) {
      if (i % 24 === 0) {
        input = { turn: 0, gas: random() < 0.8, brake: random() < 0.15, left: random() < 0.4, right: random() < 0.4, drift: random() < 0.4, nitro: random() < 0.3, reset: random() < 0.01, mini: random() < 0.3, horn: false };
      }
      car.step(DT, input, 1000 + i);
      const sum = car.x + car.y + car.z + car.yaw + car.dir + car.speed + car.progress + car.gauge;
      if (!Number.isFinite(sum) || Math.abs(car.d) > track.hw[car.i]) throw new Error(`step ${i}: d ${car.d}, sum ${sum}`);
    }
  });
});

describe('a blow', () => {
  it('turns the car round once, slows it, and leaves it on its way', () => {
    const car = rolling();
    const { dir, speed } = car;
    car.spin();
    let turned = 0;
    let before = car.yaw;
    run(car, 1.3, keys({ gas: true, left: true }), () => {
      turned += wrapAngle(car.yaw - before);
      before = car.yaw;
    });
    expect(Math.abs(turned)).toBeGreaterThan(6);
    expect(car.speed).toBeGreaterThan(speed * 0.2);
    expect(car.speed).toBeLessThan(speed * 0.6);
    expect(Math.abs(wrapAngle(car.dir - dir))).toBeLessThan(0.3);
    expect(Math.abs(car.slip)).toBeLessThan(0.3);
    run(car, 4, keys({ gas: true }));
    expect(car.speed).toBeGreaterThan(speed * 0.7);
  });

  it('does not send it back the way it came, whatever it touches meanwhile', () => {
    for (const side of [-1, 1]) {
      const car = rolling(street, 700);
      const { dir } = car;
      car.spin();
      run(car, 1.2, keys(), (t) => {
        // Leaning on the wall and on others all the way round.
        car.push(Math.cos(dir) * side, -Math.sin(dir) * side, 0.02);
        if (t < 0.6) car.dir += side * 0.004;
      });
      expect(car.speed).toBeGreaterThan(0);
      expect(Math.abs(wrapAngle(car.yaw - dir))).toBeLessThan(1.2);
    }
  });

  it('is over with a reset', () => {
    const car = rolling();
    car.spin();
    run(car, 0.2, keys());
    run(car, 0.7, keys({ reset: true }));
    expect(car.spinT).toBe(0);
  });

  it('keeps to the road on a narrow street', () => {
    const car = rolling(street, 700);
    car.spin();
    run(car, 1.5, keys(), () => {
      if (Math.abs(car.d) > street.hw[car.i]) throw new Error(`off the road: ${car.d}`);
    });
  });
});

describe('a car without a tank', () => {
  it('gets no bottles from sliding, but boosts from a drink', () => {
    const car = rolling();
    car.tank = false;
    run(car, 6, keys({ gas: true, left: true, drift: true, nitro: true }));
    expect(car.bottles).toBe(0);
    expect(car.gauge).toBe(0);
    expect(car.nitroT).toBe(0);
    car.drink();
    expect(car.nitroT).toBeGreaterThan(1);
    expect(car.events & EV.NITRO).toBeTruthy();
  });
});

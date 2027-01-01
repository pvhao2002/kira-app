// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { Keys, type Command } from './input';
import { Pad, type PadState } from './pad';

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'] as const;
type Name = (typeof NAMES)[number];

/** A pad in the hands of somebody who holds these. */
const held = (names: Name[] = [], axes: number[] = [0, 0, 0, 0]): PadState => ({
  connected: true, mapping: 'standard', axes, buttons: NAMES.map((n) => ({ pressed: names.includes(n), value: names.includes(n) ? 1 : 0 })),
});

let keys: Keys;
let pad: Pad;
let commands: Command[];
let menu: string[];
let looked: [number, number][];

beforeEach(() => {
  keys = new Keys();
  commands = [];
  menu = [];
  looked = [];
  keys.onCommand = (c) => void commands.push(c);
  pad = new Pad(keys, { way: (key) => void menu.push(key), yes: () => void menu.push('yes'), back: () => void menu.push('back'), look: (x, y) => void looked.push([x, y]) });
});

describe('a game pad on the road', () => {
  beforeEach(() => {
    keys.mode = 'race';
    pad.step([held()], 0.016);
  });

  it('drives with the triggers and the buttons under the right thumb', () => {
    for (const [name, field] of [['rt', 'gas'], ['lt', 'brake'], ['a', 'drift'], ['rb', 'drift'], ['x', 'nitro'], ['lb', 'nitro'], ['b', 'mini'], ['select', 'reset'], ['left', 'left'], ['right', 'right']] as const) {
      pad.step([held([name])], 0.016);
      expect(keys.input[field], name).toBe(true);
      pad.step([held()], 0.016);
      expect(keys.input[field], name).toBe(false);
    }
  });

  it('steers as far as the stick is pushed, and not at all while it only rests', () => {
    pad.step([held([], [0.08, 0, 0, 0])], 0.016);
    expect(keys.input.turn).toBe(0);
    pad.step([held([], [-1, 0, 0, 0])], 0.016);
    expect(keys.input.turn).toBe(1);
    pad.step([held([], [0.5, 0, 0, 0])], 0.016);
    expect(keys.input.turn).toBeLessThan(0);
    expect(keys.input.turn).toBeGreaterThan(-0.6);
  });

  it('leaves the wheel on the screen alone while nobody touches the stick', () => {
    keys.steer(0.7);
    pad.step([held()], 0.016);
    expect(keys.input.turn).toBe(0.7);
    pad.step([held([], [1, 0, 0, 0])], 0.016);
    pad.step([held()], 0.016);
    expect(keys.input.turn).toBe(0);
  });

  it('stops the race with Start, once for every press, and answers an offer', () => {
    pad.step([held(['start'])], 0.016);
    pad.step([held(['start'])], 0.016);
    pad.step([held(['up'])], 0.016);
    pad.step([held(['down'])], 0.016);
    expect(commands).toEqual(['pause', 'yes', 'no']);
  });

  it('has the horn on Y, the view under the right stick, and looks back with it pulled', () => {
    pad.step([held(['y'])], 0.016);
    expect(keys.input.horn).toBe(true);
    pad.step([held(['r3'])], 0.016);
    expect(keys.input.horn).toBe(false);
    expect(commands).toEqual(['view']);
    pad.step([held([], [0, 0, 0, 1])], 0.016);
    expect(keys.behind).toBe(true);
    pad.step([held([], [0, 0, 1, 0.3])], 0.016);
    expect(keys.behind).toBe(false);
  });

  it('lets everything go when the pad is pulled out', () => {
    pad.step([held(['rt'], [1, 0, 0, 0])], 0.016);
    pad.step([null], 0.016);
    expect(keys.input).toMatchObject({ gas: false, turn: 0 });
  });

  it('works with the trigger half down', () => {
    const half = { ...held(), buttons: [...held().buttons] };
    half.buttons[7] = { pressed: false, value: 0.5 };
    pad.step([half], 0.016);
    expect(keys.input.gas).toBe(true);
  });
});

describe('a game pad in the menus', () => {
  beforeEach(() => pad.step([held()], 0.016));

  it('goes one button on with every push, and on and on while it is held', () => {
    pad.step([held(['down'])], 0.016);
    pad.step([held(['down'])], 0.1);
    expect(menu).toEqual(['ArrowDown']);
    for (let i = 0; i < 10; i++) pad.step([held(['down'])], 0.1);
    expect(menu.length).toBeGreaterThan(4);
    expect(new Set(menu)).toEqual(new Set(['ArrowDown']));
  });

  it('takes the stick as well', () => {
    pad.step([held([], [0.1, -0.9, 0, 0])], 0.016);
    pad.step([held()], 0.016);
    pad.step([held([], [0.9, 0.3, 0, 0])], 0.016);
    expect(menu).toEqual(['ArrowUp', 'ArrowRight']);
  });

  it('presses with A, goes back with B, and is ready with Start in a room', () => {
    pad.step([held(['a'])], 0.016);
    pad.step([held(['a'])], 0.016);
    pad.step([held(['b'])], 0.016);
    expect(menu).toEqual(['yes', 'back']);
    keys.mode = 'room';
    pad.step([held(['start'])], 0.016);
    expect(commands).toEqual(['ready']);
  });

  it('does not carry the press that left the menu into the race', () => {
    pad.step([held(['a'])], 0.016);
    keys.mode = 'race';
    pad.step([held(['a'])], 0.016);
    expect(keys.input.drift).toBe(false);
    pad.step([held()], 0.016);
    pad.step([held(['a'])], 0.016);
    expect(keys.input.drift).toBe(true);
  });
});

describe('a game pad on foot', () => {
  beforeEach(() => {
    keys.mode = 'walk';
    pad.step([held()], 0.016);
  });

  it('walks where the stick points, runs when it is pushed all the way, and jumps with A', () => {
    pad.step([held([], [0, -0.6, 0, 0])], 0.016);
    expect(keys.walk.on).toBeGreaterThan(0.3);
    expect(keys.walk.run).toBe(false);
    pad.step([held(['a'], [1, 0, 0, 0])], 0.016);
    expect(keys.walk).toMatchObject({ right: 1, run: true, leap: true });
    pad.step([held()], 0.016);
    expect(keys.walk).toMatchObject({ right: 0, on: 0, leap: false });
  });

  it('talks, waves, dances, and opens the list of places', () => {
    for (const name of ['x', 'y', 'b', 'select', 'start'] as const) {
      pad.step([held([name])], 0.016);
      pad.step([held()], 0.016);
    }
    expect(commands).toEqual(['talk', 'wave', 'dance', 'places', 'pause']);
  });

  it('looks round with the other stick, as far in a second however many pictures that has', () => {
    pad.step([held([], [0, 0, 1, 0])], 0.02);
    pad.step([held([], [0, 0, 1, 0])], 0.02);
    const [slow] = looked.splice(0).map(([x]) => x * 2);
    pad.step([held([], [0, 0, 1, 0])], 0.04);
    expect(looked[0][0]).toBeCloseTo(slow);
    expect(slow).not.toBe(0);
  });
});

describe('whose pad it is', () => {
  it('knows whether somebody plays with one', () => {
    expect(pad.used).toBe(false);
    pad.step([null, held()], 0.016);
    expect(pad.used).toBe(false);
    pad.step([null, held(['a'])], 0.016);
    expect(pad.used).toBe(true);
  });

  it('does not ask for more than a pad has', () => {
    expect(() => pad.step([{ connected: true, mapping: '', axes: [], buttons: [] }], 0.016)).not.toThrow();
  });
});

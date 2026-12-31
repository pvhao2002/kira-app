// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DRIVERS } from '../shop/drivers';
import { DriverFrame } from './driver';

const DT = 1 / 60;
/** What the car does while the clock runs: it rolls along unless told otherwise. */
interface Doing {
  drifting?: boolean;
  pace?: number;
}

function watch(who = 0) {
  const frame = new DriverFrame(who);
  const line = frame.el.querySelector<HTMLElement>('.radio')!;
  return {
    frame, el: frame.el,
    lit: () => frame.el.dataset.on ?? null,
    said: () => (line.hidden ? null : line.textContent),
    go(seconds: number, { drifting = false, pace = 0.6 }: Doing = {}) {
      for (let i = 0; i < Math.round(seconds / DT); i++) frame.update(DT, drifting, false, pace);
    },
    pad: () => frame.update(DT, false, true, 0.8),
  };
}

describe('the driver in the corner', () => {
  it('is the one who was chosen, quiet and dark while nothing happens', () => {
    const { el, lit, said, go } = watch(1);
    expect(el.dataset.who).toBe('1');
    expect(el.textContent).toContain('Elena');
    expect(el.querySelector('img')!.getAttribute('src')).toContain('elena');
    go(20);
    expect([lit(), said()]).toEqual([null, null]);
  });

  it('lights up and speaks when the car really slides, not at a flick of the wheel', () => {
    const { lit, said, go } = watch();
    go(0.25, { drifting: true });
    expect([lit(), said()]).toEqual([null, null]);
    go(1);
    go(0.5, { drifting: true });
    expect([lit(), said()]).toEqual(['drift', DRIVERS[0].radio.drift[0]]);
    go(4, { drifting: true });
    expect([lit(), said()]).toEqual(['drift', null]);
    go(0.5);
    expect(lit()).toBeNull();
  });

  it('answers a boost pad at once, for a moment', () => {
    const { lit, said, go, pad } = watch(1);
    pad();
    expect([lit(), said()]).toEqual(['pad', DRIVERS[1].radio.pad[0]]);
    go(3);
    expect([lit(), said()]).toEqual([null, null]);
  });

  it('greets top speed when it is reached, and again only after the car has been slower', () => {
    const { lit, said, go } = watch();
    go(0.1, { pace: 1 });
    expect([lit(), said()]).toEqual(['top', DRIVERS[0].radio.top[0]]);
    go(30, { pace: 1 });
    expect([lit(), said()]).toEqual([null, null]);
    go(1, { pace: 0.7 });
    go(0.1, { pace: 1.2 });
    expect([lit(), said()]).toEqual(['top', DRIVERS[0].radio.top[1]]);
  });

  it('does not chatter: lines keep apart, and the same thing is not remarked on every time', () => {
    const { lit, said, go, pad } = watch();
    pad();
    go(2.5);
    expect(said()).toBeNull();
    go(0.5, { drifting: true });
    expect([lit(), said()]).toEqual(['drift', null]);
    go(1.5);
    pad();
    expect([lit(), said()]).toEqual(['pad', null]);
    go(8);
    pad();
    expect(said()).toBe(DRIVERS[0].radio.pad[1]);
    go(12);
    pad();
    expect(said()).toBe(DRIVERS[0].radio.pad[0]);
  });

  it('has something to say to what happens in the race, even right after another line', () => {
    const { frame, said, go, pad, lit } = watch(5);
    pad();
    go(1);
    frame.call('lead');
    expect(said()).toBe(DRIVERS[5].radio.lead[0]);
    // But not on top of it.
    go(0.4);
    frame.call('lost');
    expect(said()).toBe(DRIVERS[5].radio.lead[0]);
    go(3);
    frame.call('lost');
    expect([said(), lit()]).toEqual([DRIVERS[5].radio.lost[0], null]);
  });

  it('ends with a word about the finish', () => {
    const { frame, lit, said, go } = watch(2);
    go(0.5, { drifting: true });
    frame.rest('win');
    expect([lit(), said()]).toEqual([null, DRIVERS[2].radio.win[0]]);
  });

  it('falls silent when the race is over', () => {
    const { frame, lit, said, go } = watch();
    go(0.5, { drifting: true });
    frame.rest();
    expect([lit(), said()]).toEqual([null, null]);
  });

  it('leaves the page alone while nothing changes', () => {
    const { el, go } = watch();
    go(0.5, { drifting: true });
    const seen = new MutationObserver(() => {});
    seen.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
    go(1, { drifting: true });
    expect(seen.takeRecords()).toEqual([]);
  });
});

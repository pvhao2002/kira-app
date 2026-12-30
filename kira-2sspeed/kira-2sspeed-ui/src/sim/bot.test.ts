import { describe, expect, it } from 'vitest';
import { Bot } from './bot';
import { trackOf } from './maps';

const DT = 1 / 60;
const going = (): Bot => {
  const bot = new Bot(trackOf(0), 1, 1);
  bot.place(20, 0);
  run(bot, 5);
  return bot;
};
function run(bot: Bot, seconds: number): void {
  for (let t = 0; t < seconds; t += DT) bot.step(DT, 5000 + t * 1000, bot.progress);
}

describe('a computer driver under fire', () => {
  it('is turned round, loses speed and picks itself up', () => {
    const [bot, other] = [going(), going()];
    bot.spin();
    run(bot, 0.5);
    expect(Math.abs(Math.sin((bot.yaw - bot.dir) / 2))).toBeGreaterThan(0.5);
    run(bot, 0.7);
    run(other, 1.2);
    expect(bot.speed).toBeLessThan(other.speed * 0.7);
    run(bot, 8);
    run(other, 8);
    expect(bot.progress).toBeLessThan(other.progress);
    expect(bot.speed).toBeGreaterThan(20);
  });

  it('lifts while it cannot see', () => {
    const [bot, other] = [going(), going()];
    bot.dazed = 3;
    run(bot, 3);
    run(other, 3);
    expect(bot.progress).toBeLessThan(other.progress);
    expect(bot.dazed).toBe(0);
  });
});

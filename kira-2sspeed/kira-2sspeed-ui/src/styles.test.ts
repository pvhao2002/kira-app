import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('the styles never give the name of a colour to a length: a button would lose its paint', () => {
  const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  const defined = [...css.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].map(([, name, value]) => [name, value] as const);
  const colours = new Set(defined.filter(([, v]) => v.startsWith('#')).map(([name]) => name));
  expect(colours.size).toBeGreaterThan(5);
  for (const [name, value] of defined) if (colours.has(name)) expect(value, name).not.toMatch(/px|cqw|cqh|calc|min\(/);
});

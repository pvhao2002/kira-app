import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { categories, findPost, posts } from './index';
import { javaProblems } from './java';

describe('content integrity', () => {
  it('has unique, URL-safe ids', () => {
    const ids = posts.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('has posts in every category', () => {
    for (const c of categories) expect(posts.filter((p) => p.category === c.id).length).toBeGreaterThan(0);
  });

  it('fills every required text and uses kebab-case tags', () => {
    for (const p of posts) {
      expect(p.title.trim(), p.id).not.toBe('');
      expect(p.summary.trim(), p.id).not.toBe('');
      expect(p.tags.length, p.id).toBeGreaterThan(0);
      for (const tag of p.tags) expect(tag, p.id).toMatch(/^[\p{Ll}\p{N}]+(-[\p{Ll}\p{N}]+)*$/u);
    }
  });

  it('has both idioms and quick phrases with examples', () => {
    const english = posts.filter((p) => p.category === 'tieng-anh');
    expect(english.some((p) => p.kind === 'idiom')).toBe(true);
    expect(english.some((p) => p.kind === 'phrase')).toBe(true);
    for (const p of english) expect(p.examples.length, p.id).toBeGreaterThan(0);
  });

  it('finds posts by id', () => {
    expect(findPost('two-sum')?.category).toBe('java');
    expect(findPost('nope')).toBeUndefined();
  });
});

/** Proves each published Java solution compiles and prints its samples. Skipped where no JDK is installed. */
const hasJava = (() => {
  try {
    execFileSync('java', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasJava)('Java solutions run and print the sample output', () => {
  it.each(javaProblems.map((p) => [p.id, p] as const))('%s', (_id, problem) => {
    const dir = mkdtempSync(join(tmpdir(), 'kira-share-'));
    try {
      const file = join(dir, 'Main.java');
      writeFileSync(file, problem.code, 'utf8');
      const stdout = execFileSync('java', ['-Dstdout.encoding=UTF-8', file], { encoding: 'utf8', timeout: 60_000 });
      const expected = problem.samples.map((s) => s.output).join('\n');
      expect(stdout.replace(/\r\n/g, '\n').trimEnd()).toBe(expected);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

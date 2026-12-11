import type { CategoryId, Post } from './types';

/** Lower-cases and strips Vietnamese diacritics so "pho bo" matches "Phở bò". */
export function normalize(text: string): string {
  return foldWords(text, false).join(' ');
}

/**
 * Splits text into lower-case words (letters and digits only).
 * With `keepMarks` false, diacritics are dropped and đ becomes d.
 */
function foldWords(text: string, keepMarks: boolean): string[] {
  let s = text.normalize('NFC').toLowerCase();
  if (!keepMarks) s = s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  return s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** True when the query was typed with Vietnamese marks, e.g. "bò" rather than "bo". */
function hasMarks(query: string): boolean {
  return foldWords(query, true).join(' ') !== foldWords(query, false).join(' ');
}

/** Every searchable string of a post, whatever its category. */
function searchableParts(post: Post): string[] {
  const parts: string[] = [post.title, post.summary, ...post.tags];
  switch (post.category) {
    case 'nau-an':
      parts.push(...post.ingredients);
      break;
    case 'tieng-anh':
      parts.push(post.phrase, post.meaning, ...post.examples.map((e) => e.en));
      break;
    case 'meo-vat':
      parts.push(...post.steps);
      break;
    case 'java':
      parts.push(post.problem);
      break;
  }
  return parts;
}

export interface PostFilter {
  query?: string;
  category?: CategoryId;
  tag?: string;
}

/** A query word matches a text word it starts (so "hop" finds "hộp" while typing). */
const matchesAny = (word: string, textWords: readonly string[]) => textWords.some((t) => t.startsWith(word));

/**
 * Keeps posts that match the category, the tag, and every word of the query.
 * A query typed with diacritics is matched with them ("bò" ≠ "bơ"); one typed without
 * matches any marks. Title hits rank before body-only hits; otherwise the original order is kept.
 */
export function filterPosts(posts: readonly Post[], filter: PostFilter): Post[] {
  const query = filter.query ?? '';
  const keepMarks = hasMarks(query);
  const words = foldWords(query, keepMarks);
  const scored: { post: Post; score: number; index: number }[] = [];

  posts.forEach((post, index) => {
    if (filter.category && post.category !== filter.category) return;
    if (filter.tag && !post.tags.includes(filter.tag)) return;
    if (words.length === 0) {
      scored.push({ post, score: 0, index });
      return;
    }
    const body = foldWords(searchableParts(post).join(' '), keepMarks);
    if (!words.every((w) => matchesAny(w, body))) return;
    const title = foldWords(post.category === 'tieng-anh' ? `${post.title} ${post.phrase}` : post.title, keepMarks);
    const score = words.filter((w) => matchesAny(w, title)).length;
    scored.push({ post, score, index });
  });

  return scored.sort((a, b) => b.score - a.score || a.index - b.index).map((s) => s.post);
}

/** Tags of the given posts, most used first, then alphabetical. */
export function tagCounts(posts: readonly Post[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const post of posts) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'vi'));
}

/** A stable "of the day" pick: the same item all day, a different one tomorrow. */
export function pickOfTheDay<T>(items: readonly T[], date: Date): T | undefined {
  if (items.length === 0) return undefined;
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return items[day % items.length];
}

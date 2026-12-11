import { describe, expect, it } from 'vitest';
import { filterPosts, normalize, pickOfTheDay, tagCounts } from './search';
import type { Post } from './types';

const tip = (id: string, title: string, tags: string[], steps: string[] = []): Post => ({
  id,
  category: 'meo-vat',
  title,
  summary: '',
  tags,
  topic: 'doi-song',
  steps,
});

const posts: Post[] = [
  tip('a', 'Giặt áo trắng', ['giặt-ủi'], ['Ngâm với baking soda']),
  tip('b', 'Bảo quản rau', ['bếp'], ['Bọc giấy, cho vào hộp kín']),
  {
    id: 'pho',
    category: 'nau-an',
    title: 'Phở bò Hà Nội',
    summary: 'Nước dùng trong',
    tags: ['bếp', 'món-nước'],
    minutes: 240,
    servings: 6,
    level: 'kho',
    ingredients: ['Xương bò', 'Quế, hồi'],
    steps: [],
  },
  {
    id: 'break-a-leg',
    category: 'tieng-anh',
    kind: 'idiom',
    title: 'Chúc may mắn',
    phrase: 'Break a leg',
    summary: '',
    meaning: 'Chúc ai đó biểu diễn tốt',
    usage: '',
    tags: ['chúc-mừng'],
    examples: [{ en: 'Break a leg tonight!', vi: 'Tối nay diễn tốt nhé!' }],
  },
];

describe('normalize', () => {
  it.each([
    ['Phở Bò', 'pho bo'],
    ['Đường  đi ', 'duong di'],
    ['TIẾNG Anh', 'tieng anh'],
    ['', ''],
  ])('%s → %s', (input, expected) => expect(normalize(input)).toBe(expected));
});

describe('filterPosts', () => {
  const ids = (list: Post[]) => list.map((p) => p.id);

  it('returns everything for an empty filter, in order', () => {
    expect(ids(filterPosts(posts, {}))).toEqual(['a', 'b', 'pho', 'break-a-leg']);
  });

  it('matches without diacritics', () => {
    expect(ids(filterPosts(posts, { query: 'pho bo' }))).toEqual(['pho']);
  });

  it('searches inside ingredients, steps and English phrases', () => {
    expect(ids(filterPosts(posts, { query: 'que hoi' }))).toEqual(['pho']);
    expect(ids(filterPosts(posts, { query: 'baking soda' }))).toEqual(['a']);
    expect(ids(filterPosts(posts, { query: 'break leg' }))).toEqual(['break-a-leg']);
  });

  it('matches the start of words, not the middle', () => {
    const list = [tip('canh', 'Nấu canh', []), tip('ca', 'Cá rán', [])];
    expect(ids(filterPosts(list, { query: 'ca' }))).toEqual(['canh', 'ca']);
    expect(ids(filterPosts(list, { query: 'anh' }))).toEqual([]);
    expect(ids(filterPosts(posts, { query: 'hop' }))).toEqual(['b']);
  });

  it('respects diacritics when the query has them, ignores them when it does not', () => {
    const list = [tip('bo', 'Phở bò', []), tip('bơ', 'Bánh mì bơ', []), tip('bỏ', 'Bỏ rác', [])];
    expect(ids(filterPosts(list, { query: 'bo' }))).toEqual(['bo', 'bơ', 'bỏ']);
    expect(ids(filterPosts(list, { query: 'bò' }))).toEqual(['bo']);
    expect(ids(filterPosts(list, { query: 'PHỞ BÒ' }))).toEqual(['bo']);
    expect(ids(filterPosts(list, { query: 'đ' }))).toEqual([]);
  });

  it('needs every word to match', () => {
    expect(filterPosts(posts, { query: 'pho rau' })).toEqual([]);
  });

  it('filters by category and by tag', () => {
    expect(ids(filterPosts(posts, { category: 'meo-vat' }))).toEqual(['a', 'b']);
    expect(ids(filterPosts(posts, { tag: 'bếp' }))).toEqual(['b', 'pho']);
    expect(ids(filterPosts(posts, { tag: 'bếp', category: 'nau-an' }))).toEqual(['pho']);
  });

  it('ranks title hits first', () => {
    expect(ids(filterPosts(posts, { query: 'hop' }))).toEqual(['b']);
    const ranked = filterPosts([tip('x', 'Mẹo khác', ['rau']), tip('y', 'Rau sạch', [])], { query: 'rau' });
    expect(ids(ranked)).toEqual(['y', 'x']);
  });
});

describe('tagCounts', () => {
  it('counts tags, most used first', () => {
    expect(tagCounts(posts)[0]).toEqual({ tag: 'bếp', count: 2 });
    expect(tagCounts(posts)).toHaveLength(4);
  });
});

describe('pickOfTheDay', () => {
  it('is stable within a day and moves the next day', () => {
    const items = ['a', 'b', 'c'];
    const morning = pickOfTheDay(items, new Date(2026, 11, 11, 7));
    expect(pickOfTheDay(items, new Date(2026, 11, 11, 23))).toBe(morning);
    expect(pickOfTheDay(items, new Date(2026, 11, 12, 7))).not.toBe(morning);
  });

  it('returns undefined for an empty list', () => {
    expect(pickOfTheDay([], new Date())).toBeUndefined();
  });
});

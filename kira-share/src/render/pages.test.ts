import { beforeEach, describe, expect, it } from 'vitest';
import { posts } from '../content';
import { SAVED_KEY, setId, SOLVED_KEY, toggleId } from '../storage';
import { categoryPage, homePage, notFoundPage, postPage, savedPage, searchPage } from './pages';

const text = (node: Node) => node.textContent ?? '';

beforeEach(() => localStorage.clear());

describe('pages', () => {
  it('home shows every category and the daily picks', () => {
    const page = homePage(new Date(2026, 11, 11));
    const el = page.content as HTMLElement;
    expect(el.querySelectorAll('.cat')).toHaveLength(4);
    expect(text(el)).toContain('Câu nói hôm nay');
    expect(text(el)).toContain('Thử thách Java hôm nay');
  });

  it.each(posts.map((p) => [p.id]))('renders post %s', (id) => {
    const page = postPage(id);
    expect(page.accent).toBeDefined();
    expect((page.content as HTMLElement).querySelector('h1')?.textContent).toBeTruthy();
  });

  it('hides the Java solution until it is opened', () => {
    const el = postPage('two-sum').content as HTMLElement;
    const details = [...el.querySelectorAll('details')];
    expect(details.map((d) => d.open)).toEqual([false, false]);
    expect(details[1]?.querySelector('code')?.textContent).toContain('class Main');
  });

  it('filters a category by tag and query', () => {
    const el = categoryPage('nau-an', 'kho', 'ca basa').content as HTMLElement;
    expect([...el.querySelectorAll('.card-title')].map(text)).toEqual(['Cá kho tộ']);
    expect(el.querySelector('.tag.active')?.textContent).toBe('#kho');
  });

  it('searches across categories without diacritics', () => {
    const el = searchPage('git').content as HTMLElement;
    const titles = [...el.querySelectorAll('.card-title')].map(text);
    expect(titles.length).toBeGreaterThanOrEqual(2);
    expect(text(el)).toContain('kết quả');
  });

  it('lists saved posts, newest first, and ignores unknown ids', () => {
    toggleId(SAVED_KEY, 'two-sum');
    toggleId(SAVED_KEY, 'removed-post');
    toggleId(SAVED_KEY, 'break-a-leg');
    const el = savedPage().content as HTMLElement;
    expect([...el.querySelectorAll('.card-title')].map(text)).toEqual(['Break a leg', 'Two Sum — tìm hai số có tổng bằng target']);
  });

  it('shows Java progress and marks solved cards', () => {
    setId(SOLVED_KEY, 'two-sum', true);
    const el = categoryPage('java').content as HTMLElement;
    const javaCount = posts.filter((p) => p.category === 'java').length;
    expect(el.querySelector('.progress-row label')?.textContent).toBe(`Đã giải 1/${javaCount} bài`);
    expect(el.querySelector('progress')?.value).toBe(1);
    const done = [...el.querySelectorAll('.meta li.done')];
    expect(done).toHaveLength(1);
    expect(done[0]?.closest('.card')?.querySelector('.card-title')?.textContent).toContain('Two Sum');
  });

  it('links the English section to flashcard practice', () => {
    const el = categoryPage('tieng-anh').content as HTMLElement;
    expect([...el.querySelectorAll('a.cta')].map((a) => a.getAttribute('href'))).toEqual(['#/luyen-tap', '#/trac-nghiem']);
  });

  it('toggles solved on a Java post and offers share on every post', () => {
    const el = postPage('two-sum').content as HTMLElement;
    const solved = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Đánh dấu đã giải');
    solved?.click();
    expect(solved?.textContent).toBe('✓ Đã giải');
    expect(solved?.getAttribute('aria-pressed')).toBe('true');
    expect(text(el)).toContain('Chia sẻ');
    expect(text(postPage('pho-bo').content)).toContain('In công thức');
  });

  it('falls back to not-found for an unknown post', () => {
    expect(postPage('khong-co').title).toBe(notFoundPage().title);
  });
});

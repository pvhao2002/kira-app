import { describe, expect, it } from 'vitest';
import { posts } from './content';
import { escapeHtml, sharePageHtml, sharePath, shareTitle } from './share-page';
import type { Post } from './types';

describe('escapeHtml', () => {
  it('escapes markup and both quote kinds', () => {
    expect(escapeHtml(`<a href="x">Tom's & co</a>`)).toBe('&#60;a href=&#34;x&#34;&#62;Tom&#39;s &#38; co&#60;/a&#62;');
  });
});

describe('sharePageHtml', () => {
  const hostile: Post = {
    id: 'x',
    category: 'meo-vat',
    topic: 'doi-song',
    title: '"><script>alert(1)</script>',
    summary: `It's <b>bold</b> & "quoted"`,
    tags: ['a'],
    steps: [],
  };

  it('never lets post text break out of tags or attributes', () => {
    const html = sharePageHtml(hostile);
    expect(html).not.toContain('<script>alert');
    expect(html.match(/<script>/g)).toHaveLength(1); // only our redirect
    expect(html).not.toContain('<b>');
    expect(html).toContain('content="It&#39;s &#60;b&#62;bold&#60;/b&#62; &#38; &#34;quoted&#34;"');
  });

  it('has per-post Open Graph tags and sends people to the app route', () => {
    const post = posts.find((p) => p.id === 'break-a-leg')!;
    const doc = new DOMParser().parseFromString(sharePageHtml(post), 'text/html');
    const meta = (sel: string) => doc.querySelector(sel)?.getAttribute('content');
    expect(meta('meta[property="og:title"]')).toBe('Break a leg — Chúc may mắn (trước khi biểu diễn) — Kira Share');
    expect(meta('meta[property="og:description"]')).toBe(post.summary);
    expect(doc.querySelector('meta[http-equiv="refresh"]')).toBeNull();
    expect(doc.querySelector('script')?.textContent).toBe('location.replace("../../#/p/break-a-leg");');
    expect(doc.querySelector('a')?.getAttribute('href')).toBe('../../#/p/break-a-leg');
  });

  it('builds titles and paths', () => {
    expect(shareTitle(posts.find((p) => p.id === 'two-sum')!)).toContain('Two Sum');
    expect(sharePath('two-sum')).toBe('p/two-sum/');
  });
});

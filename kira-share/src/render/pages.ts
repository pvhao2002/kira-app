import { categories, findCategory, findPost, posts } from '../content';
import { h } from '../dom';
import { href } from '../router';
import { filterPosts, pickOfTheDay, tagCounts } from '../search';
import { sharePath, shareTitle } from '../share-page';
import { loadIds, SAVED_KEY, SOLVED_KEY } from '../storage';
import type { CategoryId, Post } from '../types';
import { idToggle, shareButton } from './actions';
import { metaItems, postBody } from './detail';

export interface Page {
  title: string;
  /** Category accent for the page; drives the CSS colour theme. */
  accent?: CategoryId;
  content: Node;
}

function displayTitle(post: Post): string {
  return post.category === 'tieng-anh' ? post.phrase : post.title;
}

function tagLink(tag: string, category: CategoryId, active = false): HTMLElement {
  return h(
    'a',
    {
      class: `tag${active ? ' active' : ''}`,
      href: href(active ? { name: 'category', category } : { name: 'category', category, tag }),
      'aria-current': active ? 'true' : undefined,
    },
    `#${tag}`,
  );
}

export function postCard(post: Post, solved: ReadonlySet<string> = new Set()): HTMLElement {
  const category = findCategory(post.category);
  const meta = metaItems(post).filter(Boolean);
  if (solved.has(post.id)) meta.push('✓ Đã giải');
  return h(
    'article',
    { class: 'card', 'data-accent': post.category },
    h('p', { class: 'card-kicker' }, h('span', { 'aria-hidden': 'true' }, category.icon), ' ', category.name),
    h(
      'h3',
      { class: 'card-title' },
      h('a', { href: href({ name: 'post', id: post.id }), lang: post.category === 'tieng-anh' ? 'en' : undefined }, displayTitle(post)),
    ),
    post.category === 'tieng-anh' ? h('p', { class: 'card-gloss' }, post.title) : null,
    h('p', { class: 'card-summary' }, post.summary),
    h('ul', { class: 'meta', 'aria-label': 'Thông tin' }, meta.map((m) => h('li', { class: m.startsWith('✓') ? 'done' : undefined }, m))),
  );
}

function cardGrid(list: readonly Post[], empty: string): HTMLElement {
  if (list.length === 0) return h('p', { class: 'empty' }, empty);
  const solved = new Set(loadIds(SOLVED_KEY));
  return h('div', { class: 'grid' }, list.map((p) => postCard(p, solved)));
}

export function homePage(today = new Date()): Page {
  const phrase = pickOfTheDay(
    posts.filter((p) => p.category === 'tieng-anh'),
    today,
  );
  const java = pickOfTheDay(
    posts.filter((p) => p.category === 'java'),
    today,
  );

  const hero = h(
    'section',
    { class: 'hero' },
    h('p', { class: 'eyebrow' }, 'Sổ tay chia sẻ'),
    h('h1', {}, 'Học một điều nhỏ mỗi ngày.'),
    h(
      'p',
      { class: 'lede' },
      'Công thức nấu ăn, thành ngữ tiếng Anh, mẹo vặt và bài toán Java — viết ngắn gọn, làm theo được ngay.',
    ),
  );

  const cats = h(
    'section',
    { class: 'cats', 'aria-label': 'Chủ đề' },
    categories.map((c) => {
      const count = posts.filter((p) => p.category === c.id).length;
      return h(
        'a',
        { class: 'cat', href: href({ name: 'category', category: c.id }), 'data-accent': c.id },
        h('span', { class: 'cat-icon', 'aria-hidden': 'true' }, c.icon),
        h('span', { class: 'cat-name' }, c.name),
        h('span', { class: 'cat-tagline' }, c.tagline),
        h('span', { class: 'cat-count' }, `${count} bài`),
      );
    }),
  );

  const daily = h(
    'section',
    { class: 'daily' },
    phrase && phrase.category === 'tieng-anh'
      ? h(
          'a',
          { class: 'daily-card', href: href({ name: 'post', id: phrase.id }), 'data-accent': 'tieng-anh' },
          h('span', { class: 'eyebrow' }, 'Câu nói hôm nay'),
          h('span', { class: 'daily-phrase', lang: 'en' }, `“${phrase.phrase}”`),
          h('span', { class: 'daily-gloss' }, phrase.title),
        )
      : null,
    java
      ? h(
          'a',
          { class: 'daily-card', href: href({ name: 'post', id: java.id }), 'data-accent': 'java' },
          h('span', { class: 'eyebrow' }, 'Thử thách Java hôm nay'),
          h('span', { class: 'daily-phrase' }, java.title),
          h('span', { class: 'daily-gloss' }, java.summary),
        )
      : null,
  );

  const latest = h(
    'section',
    {},
    h('h2', { class: 'section-title' }, 'Mới cập nhật'),
    cardGrid(categories.flatMap((c) => posts.filter((p) => p.category === c.id).slice(0, 2)), ''),
  );

  return { title: 'Kira Share — Sổ tay chia sẻ', content: h('div', { class: 'stack' }, hero, cats, daily, latest) };
}

export function categoryPage(id: CategoryId, tag?: string, query?: string): Page {
  const category = findCategory(id);
  const inCategory = posts.filter((p) => p.category === id);
  const list = filterPosts(inCategory, { tag, query });

  const form = h(
    'form',
    { class: 'filter', role: 'search', action: href({ name: 'category', category: id }) },
    h('label', { class: 'sr-only', for: 'filter-q' }, `Lọc trong ${category.name}`),
    h('input', {
      id: 'filter-q',
      name: 'q',
      type: 'search',
      placeholder: `Lọc trong ${category.name.toLowerCase()}…`,
      value: query ?? '',
      autocomplete: 'off',
    }),
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const q = new FormData(form).get('q');
    location.hash = href({ name: 'category', category: id, tag, query: typeof q === 'string' ? q.trim() : undefined });
  });

  const tags = h(
    'nav',
    { class: 'tags', 'aria-label': 'Lọc theo thẻ' },
    tagCounts(inCategory).map(({ tag: t }) => tagLink(t, id, t === tag)),
  );

  const status = h(
    'p',
    { class: 'muted small', role: 'status' },
    tag || query ? `${list.length} / ${inCategory.length} bài phù hợp` : `${inCategory.length} bài`,
  );
  const solvedCount = id === 'java' ? inCategory.filter((p) => loadIds(SOLVED_KEY).includes(p.id)).length : 0;
  const extra =
    id === 'java'
      ? h(
          'div',
          { class: 'progress-row' },
          h('label', { for: 'java-progress' }, `Đã giải ${solvedCount}/${inCategory.length} bài`),
          h('progress', { id: 'java-progress', max: inCategory.length, value: solvedCount }),
        )
      : id === 'tieng-anh'
        ? h(
            'div',
            { class: 'cta-row' },
            h(
              'a',
              { class: 'cta', href: href({ name: 'practice' }) },
              h('strong', {}, '🃏 Luyện flashcard'),
              h('span', {}, 'Lật thẻ, tự kiểm tra xem đã nhớ bao nhiêu câu.'),
            ),
            h(
              'a',
              { class: 'cta', href: href({ name: 'quiz' }) },
              h('strong', {}, '✍️ Trắc nghiệm'),
              h('span', {}, '10 câu chọn đáp án, chấm điểm ngay.'),
            ),
          )
        : null;

  return {
    title: `${category.name} — Kira Share`,
    accent: id,
    content: h(
      'div',
      { class: 'stack' },
      h(
        'header',
        { class: 'page-head' },
        h('p', { class: 'eyebrow' }, h('span', { 'aria-hidden': 'true' }, category.icon), ' Chủ đề'),
        h('h1', {}, category.name),
        h('p', { class: 'lede' }, category.tagline),
      ),
      extra,
      form,
      tags,
      status,
      cardGrid(list, 'Không có bài nào khớp bộ lọc. Thử bỏ thẻ hoặc đổi từ khoá.'),
    ),
  };
}

export function postPage(id: string): Page {
  const post = findPost(id);
  if (!post) return notFoundPage();
  const category = findCategory(post.category);
  const related = filterPosts(
    posts.filter((p) => p.category === post.category && p.id !== post.id),
    {},
  )
    .map((p) => ({ p, shared: p.tags.filter((t) => post.tags.includes(t)).length }))
    .sort((a, b) => b.shared - a.shared)
    .slice(0, 3)
    .map(({ p }) => p);

  const isEnglish = post.category === 'tieng-anh';
  return {
    title: `${displayTitle(post)} — Kira Share`,
    accent: post.category,
    content: h(
      'article',
      { class: 'post' },
      h(
        'nav',
        { class: 'crumbs', 'aria-label': 'Breadcrumb' },
        h('a', { href: href({ name: 'home' }) }, 'Trang chủ'),
        ' / ',
        h('a', { href: href({ name: 'category', category: post.category }) }, category.name),
      ),
      h(
        'header',
        { class: 'post-head' },
        h('h1', { lang: isEnglish ? 'en' : undefined }, isEnglish ? post.phrase : post.title),
        h('p', { class: 'lede' }, post.summary),
        h('ul', { class: 'meta' }, metaItems(post).filter(Boolean).map((m) => h('li', {}, m))),
        h(
          'div',
          { class: 'post-actions' },
          idToggle(SAVED_KEY, post.id, { on: '★ Đã lưu', off: '☆ Lưu bài' }),
          shareButton(shareTitle(post), new URL(sharePath(post.id), location.href.split('#')[0]).href),
          h('div', { class: 'tags' }, post.tags.map((t) => tagLink(t, post.category))),
        ),
      ),
      ...postBody(post),
      related.length
        ? h('section', { class: 'related' }, h('h2', { class: 'section-title' }, 'Bài liên quan'), cardGrid(related, ''))
        : null,
    ),
  };
}

export function searchPage(query: string): Page {
  const results = query ? filterPosts(posts, { query }) : [];
  return {
    title: query ? `Tìm “${query}” — Kira Share` : 'Tìm kiếm — Kira Share',
    content: h(
      'div',
      { class: 'stack' },
      h('header', { class: 'page-head' }, h('p', { class: 'eyebrow' }, 'Tìm kiếm'), h('h1', {}, query ? `“${query}”` : 'Bạn muốn tìm gì?')),
      query
        ? h('p', { class: 'muted small', role: 'status' }, `${results.length} kết quả — gõ không dấu cũng được.`)
        : h('p', { class: 'muted' }, 'Nhập từ khoá ở ô tìm kiếm phía trên, ví dụ: “pho”, “git”, “stack”, “break a leg”.'),
      query ? cardGrid(results, 'Chưa có bài nào khớp. Thử từ khoá ngắn hơn nhé.') : null,
    ),
  };
}

export function savedPage(): Page {
  const list = loadIds(SAVED_KEY)
    .map((id) => findPost(id))
    .filter((p): p is Post => p !== undefined);
  return {
    title: 'Đã lưu — Kira Share',
    content: h(
      'div',
      { class: 'stack' },
      h(
        'header',
        { class: 'page-head' },
        h('p', { class: 'eyebrow' }, 'Của bạn'),
        h('h1', {}, 'Bài đã lưu'),
        h('p', { class: 'lede' }, 'Lưu ngay trên trình duyệt này, không cần tài khoản.'),
      ),
      cardGrid(list, 'Chưa lưu bài nào. Bấm “☆ Lưu bài” ở một bài viết để xem lại sau.'),
    ),
  };
}

export function notFoundPage(): Page {
  return {
    title: 'Không tìm thấy — Kira Share',
    content: h(
      'div',
      { class: 'stack center' },
      h('h1', {}, 'Trang này không có trong sổ tay.'),
      h('p', {}, h('a', { class: 'btn', href: href({ name: 'home' }) }, 'Về trang chủ')),
    ),
  };
}

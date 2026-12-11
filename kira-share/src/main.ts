import './styles.css';
import { categories, posts } from './content';
import { h } from './dom';
import { randomPostId } from './practice';
import { releaseWakeLock } from './render/actions';
import { stopTimers } from './render/timer';
import { categoryPage, homePage, notFoundPage, postPage, savedPage, searchPage, type Page } from './render/pages';
import { practicePage } from './render/practice-page';
import { quizPage } from './render/quiz-page';
import { href, parseRoute, type Route } from './router';
import { loadTheme, saveTheme, type Theme } from './storage';

function pageFor(route: Exclude<Route, { name: 'random' }>): Page {
  switch (route.name) {
    case 'home':
      return homePage();
    case 'category':
      return categoryPage(route.category, route.tag, route.query);
    case 'post':
      return postPage(route.id);
    case 'search':
      return searchPage(route.query);
    case 'saved':
      return savedPage();
    case 'practice':
      return practicePage();
    case 'quiz':
      return quizPage();
    case 'not-found':
      return notFoundPage();
  }
}

function currentTheme(): Theme {
  return loadTheme() ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1b1813' : '#f6f1e7');
}

function themeToggle(): HTMLElement {
  const button = h('button', { class: 'icon-btn', type: 'button' });
  const paint = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    button.textContent = dark ? '☀️' : '🌙';
    button.setAttribute('aria-label', dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối');
  };
  button.addEventListener('click', () => {
    const next: Theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    saveTheme(next);
    paint();
  });
  paint();
  return button;
}

function searchBox(): HTMLFormElement {
  const input = h('input', {
    id: 'site-q',
    name: 'q',
    type: 'search',
    placeholder: 'Tìm công thức, thành ngữ, mẹo…',
    autocomplete: 'off',
  });
  const form = h(
    'form',
    { class: 'site-search', role: 'search', action: href({ name: 'search', query: '' }) },
    h('label', { class: 'sr-only', for: 'site-q' }, 'Tìm trong Kira Share'),
    input,
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input.value.trim();
    location.hash = href({ name: 'search', query });
  });
  return form;
}

function shell(): { main: HTMLElement; nav: HTMLElement; search: HTMLFormElement } {
  const nav = h(
    'nav',
    { class: 'nav', 'aria-label': 'Chủ đề' },
    categories.map((c) =>
      h('a', { href: href({ name: 'category', category: c.id }), 'data-cat': c.id, 'data-accent': c.id }, c.name),
    ),
    h('a', { href: href({ name: 'practice' }), 'data-cat': 'practice', 'data-accent': 'tieng-anh' }, '🃏 Luyện tập'),
    h('a', { class: 'nav-end', href: href({ name: 'random' }), 'data-cat': 'random' }, '🎲 Ngẫu nhiên'),
    h('a', { href: href({ name: 'saved' }), 'data-cat': 'saved' }, '★ Đã lưu'),
  );
  const search = searchBox();
  const header = h(
    'header',
    { class: 'site-header' },
    h(
      'div',
      { class: 'bar' },
      h('a', { class: 'brand', href: href({ name: 'home' }) }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'K'), 'Kira Share'),
      search,
      themeToggle(),
    ),
    nav,
  );
  const main = h('main', { id: 'main', tabindex: '-1' });
  const footer = h(
    'footer',
    { class: 'site-footer' },
    h('p', {}, 'Kira Share — sổ tay chia sẻ kiến thức nhỏ mà có võ.'),
    h('p', { class: 'muted small' }, 'Không quảng cáo, không theo dõi. Bài đã lưu và tiến độ chỉ nằm trên trình duyệt của bạn.'),
    h('p', { class: 'muted small' }, 'Mẹo: nhấn phím / để tìm kiếm nhanh.'),
  );
  const status = h('p', { id: 'sr-status', class: 'sr-only', role: 'status' });
  document.getElementById('app')!.append(header, main, footer, status);
  return { main, nav, search };
}

function start(): void {
  applyTheme(currentTheme());
  const { main, nav, search } = shell();
  let first = true;
  let lastPostId: string | undefined;

  const render = () => {
    const route = parseRoute(location.hash);
    releaseWakeLock();
    stopTimers();
    if (route.name === 'random') {
      const id = randomPostId(posts, lastPostId);
      location.replace(href(id ? { name: 'post', id } : { name: 'home' }));
      return;
    }
    if (route.name === 'post') lastPostId = route.id;
    const page = pageFor(route);
    main.replaceChildren(page.content);
    document.title = page.title;
    if (page.accent) document.documentElement.dataset.accent = page.accent;
    else delete document.documentElement.dataset.accent;

    const active = route.name === 'category' ? route.category : route.name === 'saved' ? 'saved' : route.name === 'practice' || route.name === 'quiz' ? 'practice' : undefined;
    for (const link of nav.querySelectorAll<HTMLAnchorElement>('a')) {
      if (link.dataset.cat === active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const searchInput = search.querySelector('input');
    if (searchInput) searchInput.value = route.name === 'search' ? route.query : '';

    window.scrollTo({ top: 0 });
    if (!first) main.focus({ preventScroll: true });
    first = false;
  };

  window.addEventListener('hashchange', render);
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    search.querySelector('input')?.focus();
  });
  render();
}

start();

import type { CategoryId } from './types';

export type Route =
  | { name: 'home' }
  | { name: 'category'; category: CategoryId; tag?: string; query?: string }
  | { name: 'post'; id: string }
  | { name: 'search'; query: string }
  | { name: 'saved' }
  | { name: 'practice' }
  | { name: 'quiz' }
  | { name: 'random' }
  | { name: 'not-found' };

const CATEGORY_IDS: readonly CategoryId[] = ['nau-an', 'tieng-anh', 'meo-vat', 'java'];

function isCategory(value: string): value is CategoryId {
  return (CATEGORY_IDS as readonly string[]).includes(value);
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Parses `#/path?query` (the leading `#` is optional). */
export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, '');
  const [pathPart = '', queryPart = ''] = raw.split('?', 2);
  const segments = pathPart.split('/').filter(Boolean).map(safeDecode);
  const params = new URLSearchParams(queryPart);
  const q = params.get('q')?.trim() || undefined;

  if (segments.length === 0) return { name: 'home' };
  const [head, second] = segments;
  if (head === 'c' && second && isCategory(second) && segments.length === 2) {
    const tag = params.get('tag')?.trim() || undefined;
    return { name: 'category', category: second, ...(tag && { tag }), ...(q && { query: q }) };
  }
  if (head === 'p' && second && segments.length === 2) return { name: 'post', id: second };
  if (head === 'tim' && segments.length === 1) return { name: 'search', query: q ?? '' };
  if (head === 'da-luu' && segments.length === 1) return { name: 'saved' };
  if (head === 'luyen-tap' && segments.length === 1) return { name: 'practice' };
  if (head === 'trac-nghiem' && segments.length === 1) return { name: 'quiz' };
  if (head === 'ngau-nhien' && segments.length === 1) return { name: 'random' };
  return { name: 'not-found' };
}

/** Builds the hash for a route, the inverse of `parseRoute`. */
export function href(route: Route): string {
  const query = (entries: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(entries)) if (v) params.set(k, v);
    const s = params.toString();
    return s ? `?${s}` : '';
  };
  switch (route.name) {
    case 'home':
      return '#/';
    case 'category':
      return `#/c/${route.category}${query({ tag: route.tag, q: route.query })}`;
    case 'post':
      return `#/p/${encodeURIComponent(route.id)}`;
    case 'search':
      return `#/tim${query({ q: route.query })}`;
    case 'saved':
      return '#/da-luu';
    case 'practice':
      return '#/luyen-tap';
    case 'quiz':
      return '#/trac-nghiem';
    case 'random':
      return '#/ngau-nhien';
    case 'not-found':
      return '#/404';
  }
}

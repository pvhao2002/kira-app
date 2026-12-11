import type { Post } from './types';

/** Escapes text for HTML element content and double-quoted attribute values. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Path of a post's static share page, relative to the site root. */
export function sharePath(id: string): string {
  return `p/${encodeURIComponent(id)}/`;
}

export function shareTitle(post: Post): string {
  return post.category === 'tieng-anh' ? `${post.phrase} — ${post.title}` : post.title;
}

/**
 * A tiny static page per post, written at build time. Link previews (Facebook, Zalo…) read its
 * meta tags without running JavaScript; people are sent on to the app's `#/p/<id>` by a script, not a meta
 * refresh, because some crawlers (Facebook) follow meta refreshes and would then read the generic home page.
 */
export function sharePageHtml(post: Post): string {
  const title = escapeHtml(`${shareTitle(post)} — Kira Share`);
  const description = escapeHtml(post.summary);
  const target = `../../#/p/${encodeURIComponent(post.id)}`;
  return `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Kira Share" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta name="twitter:card" content="summary" />
    <link rel="icon" href="../../favicon.svg" type="image/svg+xml" />
  </head>
  <body>
    <p><a href="${target}">${title}</a></p>
    <p>${description}</p>
    <script>location.replace(${JSON.stringify(target)});</script>
  </body>
</html>
`;
}

import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { findPost, posts } from './src/content';
import { sharePageHtml, sharePath } from './src/share-page';

/** Writes `p/<id>/index.html` for every post (link previews), and serves the same in dev. */
function sharePages(): Plugin {
  return {
    name: 'kira-share-pages',
    generateBundle() {
      for (const post of posts) {
        this.emitFile({ type: 'asset', fileName: `${sharePath(post.id)}index.html`, source: sharePageHtml(post) });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const id = req.url?.match(/^\/p\/([a-z0-9-]+)\/?(?:\?.*)?$/)?.[1];
        const post = id ? findPost(id) : undefined;
        if (!post) return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(sharePageHtml(post));
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [sharePages()],
  build: { target: 'es2022' },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts'] },
});

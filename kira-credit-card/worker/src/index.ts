import { Hono } from 'hono';
import { accessGuard } from './access';
import { cards } from './cards';
import type { Env } from './env';
import { BadRequest } from './validate';

const app = new Hono<{ Bindings: Env }>();

app.use('/api/*', accessGuard());
app.route('/api/cards', cards);
app.all('/api/*', (c) => c.json({ message: 'Không tìm thấy' }, 404));

app.onError((err, c) => {
  if (err instanceof BadRequest) return c.json({ message: err.message }, 400);
  console.error('unhandled error', err.name); // never log bodies or tokens
  return c.json({ message: 'Lỗi máy chủ, thử lại sau' }, 500);
});

export default app;

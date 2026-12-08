import { Hono } from 'hono';
import { accessGuard } from './access';
import { listBanks } from './banks';
import { cards } from './cards';
import type { WorkerEnv } from './env';
import { BadRequest } from './validate';

const app = new Hono<WorkerEnv>();

app.use('/api/*', accessGuard());
app.get('/api/banks', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  return c.json(await listBanks(c.env.DB));
});
app.route('/api/cards', cards);
app.all('/api/*', (c) => c.json({ message: 'Không tìm thấy' }, 404));

app.onError((err, c) => {
  if (err instanceof BadRequest) return c.json({ message: err.message }, 400);
  console.error('unhandled error', err.name); // never log bodies or tokens
  return c.json({ message: 'Lỗi máy chủ, thử lại sau' }, 500);
});

export default app;

export class BadRequest extends Error {}

export const KINDS = ['transport', 'stay', 'food', 'play', 'ticket', 'other'] as const;
export type Kind = (typeof KINDS)[number];

function obj(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new BadRequest('Dữ liệu không hợp lệ');
  return body as Record<string, unknown>;
}

/** Required trimmed text of 1..max characters. */
function text(value: unknown, label: string, max: number): string {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v || [...v].length > max) throw new BadRequest(`${label} cần từ 1 đến ${max} ký tự`);
  return v;
}

/** Optional text: missing/blank → null. */
function optText(value: unknown, label: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BadRequest(`${label} không hợp lệ`);
  const v = value.trim();
  if (!v) return null;
  if ([...v].length > max) throw new BadRequest(`${label} tối đa ${max} ký tự`);
  return v;
}

function optDate(value: unknown, label: string): string | null {
  const v = optText(value, label, 10);
  if (v !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) {
    throw new BadRequest(`${label} phải có dạng YYYY-MM-DD`);
  }
  return v;
}

/** Only http(s) links, so a stored link can never become a javascript: URL in the UI. */
export function optLink(value: unknown): string | null {
  const v = optText(value, 'Link', 2000);
  if (v === null) return null;
  try {
    const url = new URL(v);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {
    // fall through
  }
  throw new BadRequest('Link phải bắt đầu bằng http:// hoặc https://');
}

export function parseTrip(body: unknown) {
  const b = obj(body);
  const startDate = optDate(b.startDate, 'Ngày đi');
  const endDate = optDate(b.endDate, 'Ngày về');
  if (startDate && endDate && endDate < startDate) throw new BadRequest('Ngày về phải sau ngày đi');
  return { name: text(b.name, 'Tên chuyến đi', 80), startDate, endDate };
}

export type ItemInput = {
  kind: Kind; day: string | null; time: string | null; title: string;
  note: string | null; link: string | null; cost: number | null; done: boolean;
};

export function parseItem(body: unknown): ItemInput {
  const b = obj(body);
  if (!KINDS.includes(b.kind as Kind)) throw new BadRequest('Loại mục không hợp lệ');
  const time = optText(b.time, 'Giờ', 5);
  if (time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new BadRequest('Giờ phải có dạng HH:MM');
  let cost: number | null = null;
  if (b.cost !== undefined && b.cost !== null && b.cost !== '') {
    // Whole VND only: money is never a float here.
    if (typeof b.cost !== 'number' || !Number.isSafeInteger(b.cost) || b.cost < 0) {
      throw new BadRequest('Chi phí phải là số nguyên VND không âm');
    }
    cost = b.cost;
  }
  if (b.done !== undefined && typeof b.done !== 'boolean') throw new BadRequest('Trạng thái không hợp lệ');
  return {
    kind: b.kind as Kind,
    day: optDate(b.day, 'Ngày'),
    time,
    title: text(b.title, 'Tiêu đề', 120),
    note: optText(b.note, 'Ghi chú', 2000),
    link: optLink(b.link),
    cost,
    done: b.done === true,
  };
}

export const MAX_MESSAGE_IMAGES = 10;

export function parseMessage(body: unknown) {
  const b = obj(body);
  const ids = b.imageIds ?? [];
  if (!Array.isArray(ids) || ids.length > MAX_MESSAGE_IMAGES || ids.some((id) => typeof id !== 'string' || !id || id.length > 40)) {
    throw new BadRequest(`Tối đa ${MAX_MESSAGE_IMAGES} ảnh mỗi tin`);
  }
  if (new Set(ids).size !== ids.length) throw new BadRequest('Ảnh bị trùng');
  const msg = {
    author: text(b.author, 'Tên người gửi', 40),
    text: optText(b.text, 'Nội dung', 4000),
    link: optLink(b.link),
    imageIds: ids as string[],
  };
  if (!msg.text && !msg.link && !msg.imageIds.length) throw new BadRequest('Cần nội dung, link hoặc ảnh');
  return msg;
}

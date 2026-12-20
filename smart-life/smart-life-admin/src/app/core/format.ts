/** Vietnam has no daylight saving: input and display are always UTC+7, storage and the API always UTC. */
const VN_OFFSET_MS = 7 * 3600_000;

const pad = (n: number) => String(n).padStart(2, '0');

/** `HH:mm dd/MM/yyyy` in Vietnam time, or '—'. */
export function formatVn(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(Date.parse(iso) + VN_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} ${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** Whole VND with dot grouping, e.g. `1.290.000 ₫`. */
export function formatVnd(n: number | null | undefined): string {
  return n == null ? '—' : new Intl.NumberFormat('vi-VN').format(n) + ' ₫';
}

/** UTC ISO → a `datetime-local` value in Vietnam time; '' for none. */
export function utcToVnLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(Date.parse(iso) + VN_OFFSET_MS).toISOString().slice(0, 16);
}

/** A `datetime-local` value typed in Vietnam time → UTC ISO for the API; '' for an empty or partial value. */
export function vnLocalToUtc(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return '';
  const [, y, mo, d, h, mi] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - VN_OFFSET_MS).toISOString();
}

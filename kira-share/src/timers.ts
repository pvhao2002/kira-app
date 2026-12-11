export interface Duration {
  /** The matched text, e.g. "10 phút" or "3–4 giờ". */
  label: string;
  /** Timer length; for a range like "60–90 phút" the shorter end (check, then add more). */
  seconds: number;
}

const MAX_SECONDS = 12 * 3600;
/** "45 phút cuối" means the last 45 minutes of a longer cook, not a countdown from now: skipped. */
const DURATION = /(\d+)(?:\s*[–-]\s*(\d+))?\s*(phút|giờ|tiếng)(?![\p{L}])(?!\s*cuối)/gu;

/** Splits a recipe step into plain text and durations a cook would wait for. */
export function splitDurations(text: string): (string | Duration)[] {
  const parts: (string | Duration)[] = [];
  let last = 0;
  for (const m of text.matchAll(DURATION)) {
    const amount = Number(m[1]);
    const seconds = amount * (m[3] === 'phút' ? 60 : 3600);
    if (amount <= 0 || seconds > MAX_SECONDS) continue;
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ label: m[0], seconds });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** 90 → "1:30", 3725 → "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = String(s % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

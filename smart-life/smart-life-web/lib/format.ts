const VN = 'Asia/Ho_Chi_Minh';
const money = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 0});

/** 459000 → "459.000" (the caller adds "đ"). */
export const vnd = (n: number) => money.format(n);

function parts(iso: string) {
  const p = new Intl.DateTimeFormat('en-GB', {timeZone: VN, hour: '2-digit', minute: '2-digit', day: '2-digit',
    month: '2-digit', year: 'numeric', hourCycle: 'h23'}).formatToParts(new Date(iso));
  const get = (t: string) => p.find(x => x.type === t)!.value;
  return {hh: get('hour'), mm: get('minute'), dd: get('day'), mo: get('month'), yyyy: get('year')};
}

/** "09:05 18/12" in Vietnam time. */
export function vnTimeDay(iso: string) {
  const t = parts(iso);
  return `${t.hh}:${t.mm} ${t.dd}/${t.mo}`;
}

/** "18/12" in Vietnam time. */
export const vnDay = (iso: string) => {
  const t = parts(iso);
  return `${t.dd}/${t.mo}`;
};

/** "18/12/2026" in Vietnam time. */
export const vnDate = (iso: string) => {
  const t = parts(iso);
  return `${t.dd}/${t.mo}/${t.yyyy}`;
};

import Link from 'next/link';
import {vnd} from '@/lib/format';
import type {FiltersApplied as Filters} from '@/lib/search';

const NOTES: Record<string, string> = {
  DIMENSION_HINT: 'Số đo trong câu tìm được hiểu là kích thước, không phải giá.',
  MIN_PRICE_FROM_FILTER: 'Đã dùng giá thấp nhất bạn chọn thay cho mức trong câu tìm.',
  MAX_PRICE_FROM_FILTER: 'Đã dùng giá cao nhất bạn chọn thay cho mức trong câu tìm.'
};

/**
 * The constraints actually applied, each stated plainly (spec §8.1). A facet that came from the URL has a link that
 * drops it. ponytail: a bound read from the query text is removed by editing the text; add "remove" rewriting of q
 * if readers ask for it.
 */
export function FiltersApplied({filters, params}: {filters: Filters; params: URLSearchParams}) {
  const chips: {label: string; drop?: string[]}[] = [];
  const f = filters;
  if (f.minPrice != null && f.maxPrice != null) {
    chips.push({label: `${f.minExclusive ? 'Trên' : 'Từ'} ${vnd(f.minPrice)}đ đến ${f.maxExclusive ? 'dưới' : ''} ${vnd(f.maxPrice)}đ`.replace('  ', ' '),
      drop: ['minPrice', 'minExclusive', 'maxPrice', 'maxExclusive']});
  } else if (f.maxPrice != null) {
    chips.push({label: `${f.maxExclusive ? 'Dưới' : 'Không quá'} ${vnd(f.maxPrice)}đ`, drop: ['maxPrice', 'maxExclusive']});
  } else if (f.minPrice != null) {
    chips.push({label: `${f.minExclusive ? 'Trên' : 'Từ'} ${vnd(f.minPrice)}đ`, drop: ['minPrice', 'minExclusive']});
  }
  if (f.softPrice != null) chips.push({label: `Khoảng ${vnd(f.softPrice)}đ (ưu tiên, không phải giới hạn)`});
  if (f.inStock) chips.push({label: 'Còn hàng', drop: ['inStock']});
  for (const [k, v] of Object.entries(f.variantAttrs)) chips.push({label: k === 'color' ? `Màu ${v}` : `${k}: ${v}`});
  for (const c of f.modelCodes) chips.push({label: `Mã ${c.toUpperCase()}`});
  if (f.category) chips.push({label: `Chủ đề: ${f.category}`, drop: ['category']});

  const without = (keys: string[]) => {
    const p = new URLSearchParams(params);
    keys.forEach(k => p.delete(k));
    p.delete('cursor');
    return `/tim-kiem?${p}`;
  };
  if (chips.length === 0 && f.notes.length === 0) return null;
  return (
    <div className="font-sans text-sm">
      {chips.length > 0 && (
        <ul aria-label="Điều kiện đang áp dụng" className="flex flex-wrap gap-2">
          {chips.map(c => (
            <li key={c.label} className="inline-flex min-h-8 items-center gap-2 rounded-full border border-line bg-canvas px-3">
              {c.label}
              {c.drop && c.drop.some(k => params.has(k)) && (
                <Link href={without(c.drop)} aria-label={`Bỏ điều kiện: ${c.label}`} className="no-underline text-muted hover:text-ink">✕</Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {f.notes.filter(n => NOTES[n]).map(n => <p key={n} className="mt-2 text-muted">{NOTES[n]}</p>)}
    </div>
  );
}

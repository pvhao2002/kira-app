'use client';

import {useEffect, useId, useRef, useState} from 'react';
import type {Suggestion} from '@/lib/search';

const DEBOUNCE_MS = 200;
const MIN_CHARS = 2;

async function fetchSuggest(q: string, signal: AbortSignal): Promise<Suggestion[]> {
  const res = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`, {signal});
  return res.ok ? (await res.json()) as Suggestion[] : [];
}

/**
 * A plain GET form to /tim-kiem (works without JS), enhanced into an ARIA combobox: prefix suggestions after 200 ms,
 * the older request cancelled and any late answer ignored; Enter submits at once unless a suggestion is chosen
 * (spec §8.3 B). Text is rendered as text only.
 */
export function SearchBox({defaultValue = '', suggest = fetchSuggest, className = ''}: {
  defaultValue?: string; suggest?: (q: string, signal: AbortSignal) => Promise<Suggestion[]>; className?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const seq = useRef(0);
  const typed = useRef(false); // the prefilled query of /tim-kiem never opens a list by itself
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    const q = value.trim();
    const mine = ++seq.current;
    if (!typed.current || q.length < MIN_CHARS) {
      setItems([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      suggest(q, ctrl.signal).then(list => {
        if (mine !== seq.current) return; // a newer keystroke owns the list
        setItems(list);
        setActive(-1);
        setOpen(list.length > 0 && document.activeElement === input.current); // late answer after blur
      }).catch(() => {});
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [value, suggest]);

  const expanded = open && items.length > 0;
  const choose = (s: Suggestion) => {
    window.location.assign(s.path ?? `/tim-kiem?q=${encodeURIComponent(s.text)}`);
  };

  return (
    <form role="search" action="/tim-kiem" method="get" className={`relative font-sans ${className}`}>
      <label htmlFor={`${id}-q`} className="sr-only">Tìm sản phẩm, hướng dẫn</label>
      <input ref={input} id={`${id}-q`} name="q" type="search" value={value} maxLength={200} autoComplete="off"
             placeholder="Tìm: đèn bàn, chuột G304, quà dưới 500k" role="combobox" aria-autocomplete="list"
             aria-expanded={expanded} aria-controls={`${id}-list`}
             aria-activedescendant={expanded && active >= 0 ? `${id}-o${active}` : undefined}
             onChange={e => { typed.current = true; setValue(e.target.value); setOpen(true); }}
             onBlur={() => setTimeout(() => setOpen(false), 150)}
             onKeyDown={e => {
               if (e.key === 'Escape') { setOpen(false); setActive(-1); return; }
               if (!expanded) return;
               if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(items.length - 1, a + 1)); }
               if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
               if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(items[active]); }
             }}
             className="h-11 w-full rounded-lg border border-line bg-white pl-3 pr-20 text-[0.9375rem] text-ink placeholder:text-muted"/>
      <button type="submit" className="absolute right-1 top-1 h-9 rounded-md bg-brand-strong px-3 text-sm font-semibold text-white">
        Tìm
      </button>
      {expanded && (
        <ul id={`${id}-list`} role="listbox" aria-label="Gợi ý"
            className="absolute left-0 right-0 top-12 z-20 overflow-hidden rounded-lg border border-line bg-white shadow-lg">
          {items.map((s, n) => (
            <li key={`${s.kind}${s.path ?? s.text}`} id={`${id}-o${n}`} role="option" aria-selected={n === active}
                onMouseDown={e => { e.preventDefault(); choose(s); }}
                className={`cursor-pointer px-3 py-2.5 text-[0.9375rem] ${n === active ? 'bg-brand-soft text-brand-deep' : 'text-ink'}`}>
              {s.text}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

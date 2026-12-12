// kira-travel client: plain DOM, no build. User text is only ever set as text nodes (never innerHTML);
// innerHTML is used only for the constant SVG icon paths below.
import { findLinks } from './links.js';

const ICONS = {
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.63l-19 6.5a.5.5 0 0 0-.02.93l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98"/><path d="m15.41 6.51-6.82 3.98"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  map: '<path d="M14.11 5.55a2 2 0 0 0 1.78 0l3.66-1.83A1 1 0 0 1 21 4.62v12.76a1 1 0 0 1-.55.9l-4.55 2.27a2 2 0 0 1-1.79 0l-4.21-2.1a2 2 0 0 0-1.79 0l-3.66 1.83A1 1 0 0 1 3 19.38V6.62a1 1 0 0 1 .55-.9l4.55-2.27a2 2 0 0 1 1.79 0z"/><path d="M15 5.76v15"/><path d="M9 3.24v15"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  bed: '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  mountain: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
  pin: '<path d="M20 10c0 5-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  listPlus: '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  bag: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
};
const KINDS = {
  transport: { icon: 'car', label: 'Di chuyển' },
  stay: { icon: 'bed', label: 'Lưu trú' },
  food: { icon: 'food', label: 'Ăn uống' },
  play: { icon: 'mountain', label: 'Vui chơi' },
  ticket: { icon: 'ticket', label: 'Vé' },
  other: { icon: 'pin', label: 'Khác' },
};
const kindVar = (k) => `--k: var(--k-${k})`;
const app = document.getElementById('app');
const dlg = document.getElementById('dlg');

/* ---------- tiny helpers ---------- */

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (['value', 'checked', 'disabled', 'required', 'hidden'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

function icon(name, cls = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `i ${cls}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}

async function api(path, { method = 'GET', json, body, headers } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: json !== undefined ? { 'content-type': 'application/json' } : headers,
    body: json !== undefined ? JSON.stringify(json) : body,
  });
  if (!res.ok) {
    let msg = `Lỗi ${res.status}`;
    try { msg = (await res.json()).message || msg; } catch { /* not json */ }
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

const pad = (n) => String(n).padStart(2, '0');
const money = (n) => new Intl.NumberFormat('vi-VN').format(n) + ' ₫';
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayKey(new Date());
const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
const fmtDay = (s) => toDate(s).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtTime = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const safeLink = (url) => (/^https?:\/\//.test(url) ? url : null);
const extLink = (url, ...children) => h('a', { href: safeLink(url), target: '_blank', rel: 'noopener noreferrer' }, ...children);
const shortUrl = (url) => { const s = url.replace(/^https?:\/\/(www\.)?/, ''); return s.length > 38 ? s.slice(0, 36) + '…' : s; };

function dateRange(t) {
  if (!t.startDate) return 'Chưa chọn ngày';
  return t.endDate && t.endDate !== t.startDate ? `${fmtDay(t.startDate)} → ${fmtDay(t.endDate)}` : fmtDay(t.startDate);
}

/** Where the trip stands relative to today: countdown, in progress, or over. */
function tripStatus(t) {
  if (!t.startDate) return null;
  const now = today();
  const end = t.endDate || t.startDate;
  if (now < t.startDate) {
    const n = daysBetween(now, t.startDate);
    return { cls: '', text: n === 1 ? 'Mai đi rồi!' : `Còn ${n} ngày` };
  }
  if (now <= end) return { cls: 'now', text: `Đang đi · Ngày ${daysBetween(t.startDate, now) + 1}` };
  return { cls: 'past', text: 'Đã đi' };
}

function linkify(text) {
  const out = [];
  let last = 0;
  for (const { index, raw, href } of findLinks(text)) {
    out.push(text.slice(last, index), extLink(href, shortUrl(raw)));
    last = index + raw.length;
  }
  out.push(text.slice(last));
  return out;
}

const empty = (iconName, title, text, ...extra) =>
  h('div', { class: 'empty' }, h('div', { class: 'art' }, icon(iconName)), h('strong', {}, title), h('div', {}, text), ...extra);

function openDialog(...children) {
  dlg.className = '';
  dlg.replaceChildren(...children);
  dlg.showModal();
}
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // tap backdrop to close

/** Wires a dialog form: shows progress on the submit button, keeps the dialog open with the server's message on failure. */
function onSave(save) {
  return async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Đang lưu…';
    try { await save(new FormData(e.target)); dlg.close(); } catch (err) { toast(err.message); } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  };
}

const sheetActions = (onDelete) => h('div', { class: 'sheet-actions' },
  onDelete && h('button', { type: 'button', class: 'btn ghost danger', onclick: onDelete }, icon('trash', 'sm'), 'Xoá'),
  h('span', { class: 'grow' }),
  h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, 'Huỷ'),
  h('button', { type: 'submit', class: 'btn primary' }, 'Lưu'));

/* ---------- state + realtime ---------- */

let state = null; // { trip, items, messages }
let tab = 'plan';
let kindFilter = null;
let room = null; // { id, ws, retry, ping }

const sortItems = (items) => items.sort((a, b) =>
  (a.day == null) - (b.day == null) || (a.day ?? '').localeCompare(b.day ?? '') ||
  (a.time == null) - (b.time == null) || (a.time ?? '').localeCompare(b.time ?? '') || a.id - b.id);
const upsert = (list, row) => { const i = list.findIndex((x) => x.id === row.id); i < 0 ? list.push(row) : (list[i] = row); };

function apply(ev) {
  if (!state) return;
  switch (ev.type) {
    case 'item': upsert(state.items, ev.data); sortItems(state.items); break;
    case 'item-deleted': state.items = state.items.filter((x) => x.id !== ev.data.id); break;
    case 'message': upsert(state.messages, ev.data); state.messages.sort((a, b) => a.id - b.id); break; // live events can arrive out of order
    case 'message-deleted': state.messages = state.messages.filter((x) => x.id !== ev.data.id); break;
    case 'trip': state.trip = ev.data; break;
    case 'trip-deleted': toast('Chuyến đi đã bị xoá'); location.hash = '#/'; return;
  }
  refresh();
}

function connect(id) {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/trips/${id}/ws`);
  const r = { id, ws, retry: room?.id === id ? room.retry : 0, ping: null };
  room = r;
  ws.onopen = async () => {
    setOnline(true);
    r.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000);
    if (r.retry > 0) { // reconnected: reload whatever happened while we were offline
      r.retry = 0;
      try { state = await api(`/trips/${id}`); refresh(); } catch { /* next event will retry */ }
    }
  };
  ws.onmessage = (e) => { if (e.data !== 'pong') apply(JSON.parse(e.data)); };
  ws.onclose = () => {
    clearInterval(r.ping);
    if (room !== r) return;
    setOnline(false);
    setTimeout(() => { if (room === r) connect(id); }, Math.min(30000, 1000 * 2 ** r.retry++));
  };
}

function closeRoom() {
  const r = room;
  room = null;
  if (r) { clearInterval(r.ping); r.ws.close(); }
}

function setOnline(on) {
  const pill = document.getElementById('live');
  if (!pill) return;
  pill.replaceChildren(h('span', { class: 'dot' + (on ? ' on' : '') }), on ? 'Trực tiếp' : 'Đang nối lại…');
  pill.title = on ? 'Thay đổi của mọi người hiện ngay lập tức' : 'Mất kết nối, đang thử lại';
}

/* ---------- routing ---------- */

async function route() {
  const [, t, id, sub] = location.hash.split('/');
  try {
    if (t === 't' && id) await openTrip(id, sub === 'board' ? 'board' : 'plan');
    else await showHome();
  } catch (err) {
    app.replaceChildren(empty('map', 'Không mở được trang', err.message,
      h('p', {}, h('a', { class: 'btn', href: '#/' }, icon('back', 'sm'), 'Về danh sách'))));
  }
}
window.addEventListener('hashchange', route);

const skeleton = (n) => Array.from({ length: n }, () => h('div', { class: 'skeleton' }));

/* ---------- home ---------- */

async function showHome() {
  closeRoom();
  state = null;
  document.title = 'Kira Travel';
  const bar = h('header', { class: 'appbar' },
    h('div', { class: 'brand grow' }, h('span', { class: 'logo' }, icon('bag')), 'Kira Travel'),
    h('button', { class: 'btn primary', onclick: () => tripForm() }, icon('plus', 'sm'), 'Chuyến mới'));
  app.replaceChildren(bar, ...skeleton(3));
  const trips = await api('/trips');
  app.replaceChildren(bar, trips.length
    ? h('div', { class: 'stack' }, trips.map((t) => {
        const st = tripStatus(t);
        return h('a', { class: 'card trip', href: `#/t/${t.id}` },
          h('span', { class: 'thumb', 'aria-hidden': 'true' }, [...t.name][0]?.toUpperCase()),
          h('div', { class: 'grow' },
            h('div', { class: 'title' }, t.name),
            h('div', { class: 'muted' }, dateRange(t)),
            st && h('span', { class: `status ${st.cls}` }, st.text)));
      }))
    : empty('map', 'Chưa có chuyến nào', 'Tạo một chuyến, gửi link cho cả nhóm, rồi cùng lên kế hoạch.',
        h('p', {}, h('button', { class: 'btn primary', onclick: () => tripForm() }, icon('plus', 'sm'), 'Tạo chuyến đầu tiên'))));
}

function tripForm(trip) {
  const del = trip && (async () => {
    if (!confirm(`Xoá chuyến "${trip.name}" cùng toàn bộ kế hoạch và tin nhắn? Không hoàn tác được.`)) return;
    try { await api(`/trips/${trip.id}`, { method: 'DELETE' }); dlg.close(); location.hash = '#/'; } catch (err) { toast(err.message); }
  });
  openDialog(h('form', { class: 'stack', onsubmit: onSave(async (f) => {
    const body = { name: f.get('name'), startDate: f.get('startDate'), endDate: f.get('endDate') };
    if (trip) apply({ type: 'trip', data: await api(`/trips/${trip.id}`, { method: 'PUT', json: body }) });
    else location.hash = `#/t/${(await api('/trips', { method: 'POST', json: body })).id}`;
  }) },
    h('h1', {}, trip ? 'Sửa chuyến đi' : 'Chuyến đi mới'),
    h('label', {}, 'Tên chuyến', h('input', { name: 'name', required: true, maxlength: 80, value: trip?.name ?? '', placeholder: 'Đà Lạt 3N2Đ', autocomplete: 'off' })),
    h('div', { class: 'grid2' },
      h('label', {}, 'Ngày đi', h('input', { type: 'date', name: 'startDate', value: trip?.startDate ?? '' })),
      h('label', {}, 'Ngày về', h('input', { type: 'date', name: 'endDate', value: trip?.endDate ?? '' }))),
    sheetActions(del),
  ));
}

/* ---------- trip ---------- */

async function openTrip(id, nextTab) {
  if (state?.trip.id !== id) {
    closeRoom();
    kindFilter = null;
    app.replaceChildren(...skeleton(4));
    state = await api(`/trips/${id}`);
    connect(id);
  }
  tab = nextTab;
  renderTrip();
}

/** Builds the trip page skeleton. Live updates only call refresh(), so the composer keeps focus and text. */
function renderTrip() {
  const id = state.trip.id;
  const online = room?.ws.readyState === 1;
  const tabLink = (key, href, iconName, label) => h('a', { href, 'aria-current': tab === key ? 'page' : null },
    icon(iconName, 'sm'), label, h('span', { class: 'count', id: `count-${key}` }));
  app.replaceChildren(
    h('section', { class: 'hero on-hero' },
      h('div', { class: 'appbar' },
        h('a', { class: 'btn icon ghost', href: '#/', 'aria-label': 'Về danh sách chuyến đi' }, icon('back')),
        h('span', { class: 'pill', id: 'live' }),
        h('span', { class: 'grow' }),
        h('button', { class: 'btn icon ghost', 'aria-label': 'Chia sẻ link cho nhóm', onclick: share }, icon('share')),
        h('button', { class: 'btn icon ghost', 'aria-label': 'Sửa chuyến đi', onclick: () => tripForm(state.trip) }, icon('more'))),
      h('div', { class: 'hero-body' }, h('h1', { id: 'trip-name' }), h('div', { class: 'sub', id: 'trip-sub' }))),
    h('nav', { class: 'tabs', 'aria-label': 'Chế độ xem' },
      tabLink('plan', `#/t/${id}`, 'map', 'Kế hoạch'),
      tabLink('board', `#/t/${id}/board`, 'chat', 'Tham khảo')),
    h('section', { id: 'content' }),
    tab === 'board' && composer(),
  );
  setOnline(online);
  refresh(true);
}

function refresh(first = false) {
  const content = document.getElementById('content');
  if (!content || !state) return;
  const { trip } = state;
  document.getElementById('trip-name').textContent = trip.name;
  const st = tripStatus(trip);
  document.getElementById('trip-sub').replaceChildren(h('span', {}, dateRange(trip)), st ? h('span', { class: 'pill' }, st.text) : '');
  document.getElementById('count-plan').textContent = state.items.length;
  document.getElementById('count-board').textContent = state.messages.length;
  document.title = `${trip.name} · Kira Travel`;
  if (tab === 'plan') content.replaceChildren(planView());
  else {
    const nearBottom = innerHeight + scrollY >= document.body.scrollHeight - 200;
    content.replaceChildren(boardView());
    if (first || nearBottom) scrollTo(0, document.body.scrollHeight);
  }
}

async function share() {
  const url = location.href.replace(/\/board$/, '');
  if (navigator.share) { try { await navigator.share({ title: state.trip.name, url }); } catch { /* cancelled */ } return; }
  await navigator.clipboard.writeText(url);
  toast('Đã copy link — gửi cho cả nhóm nhé');
}

/* ---------- plan tab ---------- */

function planView() {
  const { items, trip } = state;
  if (!items.length && !trip.startDate) {
    return empty('map', 'Kế hoạch đang trống', 'Thêm chuyến xe, khách sạn, quán ăn, chỗ chơi, vé… hoặc chọn ngày đi để chia theo từng ngày.',
      h('p', {}, h('button', { class: 'btn primary', onclick: () => itemForm() }, icon('plus', 'sm'), 'Thêm mục đầu tiên')));
  }
  const totals = {};
  for (const it of items) if (it.cost != null) totals[it.kind] = (totals[it.kind] ?? 0) + it.cost;
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  const done = items.filter((i) => i.done).length;
  const present = Object.keys(KINDS).filter((k) => items.some((i) => i.kind === k));
  const visible = kindFilter ? items.filter((i) => i.kind === kindFilter) : items;

  // Every day of the trip gets a section (so each day has its own "+"), plus any item days outside the range.
  const groups = new Map();
  if (trip.startDate && !kindFilter) {
    const end = trip.endDate || trip.startDate;
    for (let d = toDate(trip.startDate), n = 0; dayKey(d) <= end && n < 60; d.setDate(d.getDate() + 1), n++) groups.set(dayKey(d), []);
  }
  for (const it of visible) {
    const key = it.day ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  const keys = [...groups.keys()].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));

  const filterChip = (k, ...label) => h('button', {
    class: 'chip', style: k ? kindVar(k) : null, 'aria-pressed': String(kindFilter === k),
    onclick: () => { kindFilter = kindFilter === k ? null : k; refresh(); },
  }, ...label);

  return h('div', {},
    h('div', { class: 'card summary' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Tổng chi phí dự kiến'), h('div', { class: 'big' }, money(sum))),
        h('div', { style: 'text-align:right' }, h('div', { class: 'muted' }, 'Đã chốt'), h('div', { class: 'big' }, `${done}/${items.length}`))),
      h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Tiến độ kế hoạch', 'aria-valuemin': '0',
        'aria-valuemax': String(items.length), 'aria-valuenow': String(done) },
        h('span', { style: `width:${items.length ? (done / items.length) * 100 : 0}%` })),
      present.length > 0 && h('div', { class: 'chips', role: 'group', 'aria-label': 'Lọc theo loại' },
        filterChip(null, 'Tất cả'),
        present.map((k) => filterChip(k, icon(KINDS[k].icon, 'sm'), KINDS[k].label, totals[k] ? ` · ${money(totals[k])}` : '')))),
    keys.map((day) => {
      const list = groups.get(day);
      const { title, sub } = dayLabel(day, trip);
      return [
        h('div', { class: 'day-head' },
          h('h2', {}, title), sub && h('span', { class: 'muted' }, sub), h('span', { class: 'grow' }),
          h('button', { class: 'btn ghost', style: 'min-height:36px;padding:0 10px', 'aria-label': `Thêm vào ${title}`,
            onclick: () => itemForm(null, { day: day || null, kind: kindFilter ?? undefined }) }, icon('plus', 'sm'), 'Thêm')),
        h('div', { class: 'card' }, list.length ? list.map(itemRow) : h('div', { class: 'muted', style: 'padding:4px 0' }, 'Chưa có gì cho ngày này.')),
      ];
    }),
    !visible.length && kindFilter && h('p', { class: 'empty' }, 'Không có mục nào thuộc loại này.'),
  );
}

function dayLabel(day, trip) {
  if (!day) return { title: 'Chưa xếp ngày', sub: null };
  if (!trip.startDate) return { title: fmtDay(day), sub: null };
  const n = daysBetween(trip.startDate, day) + 1;
  return n >= 1 ? { title: `Ngày ${n}`, sub: fmtDay(day) } : { title: fmtDay(day), sub: null };
}

function itemRow(it) {
  const k = KINDS[it.kind];
  return h('div', { class: 'item' + (it.done ? ' done' : ''), style: kindVar(it.kind) },
    h('span', { class: 'badge', title: k.label }, icon(k.icon)),
    h('div', { class: 'grow item-body', role: 'button', tabindex: '0', 'aria-label': `Sửa ${it.title}`,
      onclick: (e) => { if (!e.target.closest('a')) itemForm(it); },
      onkeydown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); itemForm(it); } } },
      it.time && h('div', { class: 'time' }, it.time),
      h('div', { class: 'title' }, it.title),
      it.note && h('div', { class: 'note' }, linkify(it.note)),
      (it.cost != null || !!it.link || !!it.done) && h('div', { class: 'meta-line' },
        !!it.done && h('span', { class: 'booked' }, icon('check', 'sm'), 'Đã chốt'),
        it.cost != null && h('span', {}, money(it.cost)),
        it.link && extLink(it.link, icon('external', 'sm'), host(it.link)))),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !!it.done, 'aria-label': `Đã chốt: ${it.title}`,
        onchange: (e) => saveItem({ ...it, done: e.target.checked }, it.id).catch((err) => { toast(err.message); e.target.checked = !e.target.checked; }) }),
      h('span', {}, icon('check', 'sm'))));
}

async function saveItem(body, id) {
  const item = await api(`/trips/${state.trip.id}/items${id ? '/' + id : ''}`, { method: id ? 'PUT' : 'POST', json: body });
  apply({ type: 'item', data: item });
  return item;
}

/** Add or edit a plan item; `prefill` seeds a new item (e.g. from a day's "+" or a board message). */
function itemForm(it, prefill = {}) {
  const v = { kind: 'other', ...prefill, ...it };
  const { startDate, endDate } = state.trip;
  const del = it && (async () => {
    if (!confirm(`Xoá "${it.title}" khỏi kế hoạch?`)) return;
    try {
      await api(`/trips/${state.trip.id}/items/${it.id}`, { method: 'DELETE' });
      apply({ type: 'item-deleted', data: { id: it.id } });
      dlg.close();
    } catch (err) { toast(err.message); }
  });
  const cost = h('input', { id: 'f-cost', name: 'cost', inputmode: 'numeric', autocomplete: 'off', placeholder: '350.000',
    value: v.cost != null ? new Intl.NumberFormat('vi-VN').format(v.cost) : '',
    oninput: (e) => { const d = e.target.value.replace(/\D/g, ''); e.target.value = d ? new Intl.NumberFormat('vi-VN').format(Number(d)) : ''; } });
  openDialog(h('form', { class: 'stack', onsubmit: onSave(async (f) => {
    const digits = String(f.get('cost') ?? '').replace(/\D/g, '');
    await saveItem({
      kind: f.get('kind'), title: f.get('title'), day: f.get('day'), time: f.get('time'),
      cost: digits ? Number(digits) : null, link: f.get('link'), note: f.get('note'), done: !!it?.done,
    }, it?.id);
    if (!it && tab !== 'plan') { location.hash = `#/t/${state.trip.id}`; toast('Đã thêm vào kế hoạch'); }
  }) },
    h('h1', {}, it ? 'Sửa mục' : 'Thêm vào kế hoạch'),
    h('fieldset', { style: 'border:0;padding:0;margin:0' },
      h('legend', { class: 'muted', style: 'font-weight:500;font-size:0.85rem;padding:0' }, 'Loại'),
      h('div', { class: 'kind-picker' }, Object.entries(KINDS).map(([k, { icon: ic, label }]) =>
        h('label', { class: 'kind-opt', style: kindVar(k) },
          h('input', { type: 'radio', name: 'kind', value: k, checked: k === v.kind }), icon(ic, 'sm'), label)))),
    h('label', {}, 'Tiêu đề', h('input', { name: 'title', required: true, maxlength: 120, value: v.title ?? '', autocomplete: 'off',
      placeholder: 'Xe giường nằm Sài Gòn → Đà Lạt' })),
    h('div', { class: 'grid2' },
      h('label', {}, 'Ngày', h('input', { type: 'date', name: 'day', value: v.day ?? '', min: startDate, max: endDate })),
      h('label', {}, 'Giờ', h('input', { type: 'time', name: 'time', value: v.time ?? '' }))),
    h('label', { for: 'f-cost' }, 'Chi phí', h('div', { class: 'affix' }, cost, h('span', {}, '₫'))),
    h('label', {}, 'Link booking / bản đồ', h('input', { type: 'url', name: 'link', value: v.link ?? '', placeholder: 'https://', autocomplete: 'off' })),
    h('label', {}, 'Ghi chú', h('textarea', { name: 'note', rows: 3, maxlength: 2000, value: v.note ?? '' })),
    sheetActions(del),
  ));
}

/* ---------- board tab (group chat of links / notes / photos) ---------- */

const myName = () => localStorage.getItem('kira-travel-name');
const hue = (name) => [...name].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 360, 7);

function askName() {
  return new Promise((resolve) => {
    openDialog(h('form', { class: 'stack', onsubmit: (e) => {
      e.preventDefault();
      const name = new FormData(e.target).get('name').trim();
      if (!name) return;
      localStorage.setItem('kira-travel-name', name);
      document.getElementById('whoami')?.replaceChildren(name);
      dlg.close();
      refresh();
      resolve(name);
    } },
      h('h1', {}, 'Bạn tên gì?'),
      h('p', { class: 'muted', style: 'margin:0' }, 'Tên hiện trên tin bạn gửi. Không cần đăng nhập, chỉ lưu trên máy này.'),
      h('label', {}, 'Tên hiển thị', h('input', { name: 'name', required: true, maxlength: 40, value: myName() ?? '', autofocus: true, autocomplete: 'nickname' })),
      h('div', { class: 'sheet-actions' }, h('span', { class: 'grow' }), h('button', { type: 'submit', class: 'btn primary' }, 'Xong'))));
    dlg.addEventListener('close', () => resolve(myName()), { once: true });
  });
}

function sepLabel(key) {
  const now = today();
  if (key === now) return 'Hôm nay';
  if (daysBetween(key, now) === 1) return 'Hôm qua';
  return fmtDay(key);
}

function boardView() {
  const me = myName();
  if (!state.messages.length) {
    return empty('chat', 'Gom ý tưởng vào đây', 'Dán link booking, review quán ăn, ảnh, ghi chú… cả nhóm thấy ngay. Thấy ổn thì bấm “Lên kế hoạch”.');
  }
  const out = [];
  let prev = null;
  for (const m of state.messages) {
    const day = dayKey(new Date(m.createdAt));
    const newDay = !prev || dayKey(new Date(prev.createdAt)) !== day;
    if (newDay) out.push(h('div', { class: 'sep' }, sepLabel(day)));
    // Same sender within 5 minutes reads as one burst: name and avatar shown once.
    const first = newDay || prev.author !== m.author || new Date(m.createdAt) - new Date(prev.createdAt) > 300000;
    const mine = m.author === me;
    const card = m.link ?? findLinks(m.text ?? '')[0]?.href;
    out.push(h('div', { class: 'msg-wrap' + (mine ? ' mine' : '') },
      first && !mine && h('div', { class: 'who', style: 'margin-left:52px' }, m.author),
      h('div', { class: 'msg' + (mine ? ' mine' : '') + (first ? ' first' : '') },
        h('span', { class: 'avatar' + (first ? '' : ' ghost'), style: `--h:${hue(m.author)}`, 'aria-hidden': 'true' }, [...m.author][0]?.toUpperCase()),
        h('div', { class: 'bubble' },
          m.imageIds.length > 0 && h('div', { class: 'photos' + (m.imageIds.length > 1 ? ' multi' : ''), style: `--cols:${gridCols(m.imageIds.length)}` },
            m.imageIds.map((id, n) => h('button', { class: 'photo-btn', 'aria-label': `Xem ảnh ${n + 1} / ${m.imageIds.length}`, onclick: () => showPhoto(id) },
              h('img', { src: `/api/images/${id}`, alt: m.text ? `Ảnh: ${m.text.slice(0, 60)}` : 'Ảnh tham khảo', loading: 'lazy', decoding: 'async' })))),
          m.text && h('div', { class: 'note' }, linkify(m.text)),
          card && h('a', { class: 'linkcard', href: safeLink(card), target: '_blank', rel: 'noopener noreferrer' },
            icon('external', 'sm'), h('span', {}, host(card))))),
      h('div', { class: 'actions', style: mine ? null : 'margin-left:40px' },
        h('span', { style: 'padding:0 6px' }, fmtTime(m.createdAt)),
        h('button', { onclick: () => toPlan(m) }, icon('listPlus', 'sm'), 'Lên kế hoạch'),
        h('button', { 'aria-label': 'Xoá tin', onclick: () => deleteMessage(m) }, icon('trash', 'sm')))));
    prev = m;
  }
  return h('div', { class: 'board' }, out);
}

/** 1 photo full width, 2 or 4 in two columns, otherwise three. */
const gridCols = (n) => (n === 1 ? 1 : n === 2 || n === 4 ? 2 : 3);

/** Full-screen viewer over every photo on the board: arrows, ←/→ keys or swipe to move, Esc / ✕ / tap outside to close. */
function showPhoto(imageId) {
  const photos = state.messages.flatMap((m) => m.imageIds.map((id) => ({ m, id })));
  let i = Math.max(0, photos.findIndex((p) => p.id === imageId));
  const img = h('img', { alt: '', decoding: 'async' });
  const counter = h('span', { class: 'lb-count', 'aria-live': 'polite' });
  const original = h('a', { class: 'btn icon ghost', target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Mở ảnh gốc trong tab mới' }, icon('external'));
  const caption = h('div', { class: 'lb-caption' });
  const show = (n) => {
    i = (n + photos.length) % photos.length;
    const { m, id } = photos[i];
    img.src = original.href = `/api/images/${id}`;
    img.alt = m.text ? `Ảnh: ${m.text.slice(0, 80)}` : `Ảnh của ${m.author}`;
    counter.textContent = photos.length > 1 ? `${i + 1} / ${photos.length}` : '';
    caption.replaceChildren(h('div', { class: 'muted' }, `${m.author} · ${fmtTime(m.createdAt)}`), m.text && h('div', { class: 'note' }, linkify(m.text)));
  };
  const many = photos.length > 1;
  const arrow = (dir) => h('button', { class: `lb-nav ${dir}`, 'aria-label': dir === 'prev' ? 'Ảnh trước' : 'Ảnh sau',
    onclick: () => show(i + (dir === 'prev' ? -1 : 1)) }, icon(dir));
  let startX = null;
  const stage = h('div', { class: 'lb-stage',
    onclick: (e) => { if (e.target === e.currentTarget) dlg.close(); },
    onpointerdown: (e) => { startX = e.clientX; },
    onpointerup: (e) => {
      const dx = startX == null ? 0 : e.clientX - startX;
      startX = null;
      if (many && Math.abs(dx) > 50) show(i + (dx < 0 ? 1 : -1));
    } },
    many && arrow('prev'), img, many && arrow('next'));
  const onKey = (e) => {
    if (e.key === 'ArrowLeft' && many) show(i - 1);
    if (e.key === 'ArrowRight' && many) show(i + 1);
  };
  dlg.className = 'lightbox';
  dlg.replaceChildren(
    h('div', { class: 'lb-bar' }, counter, h('span', { class: 'grow' }), original,
      h('button', { class: 'btn icon ghost', 'aria-label': 'Đóng', onclick: () => dlg.close() }, icon('x'))),
    stage, caption);
  dlg.addEventListener('keydown', onKey);
  dlg.addEventListener('close', () => dlg.removeEventListener('keydown', onKey), { once: true });
  show(i);
  dlg.showModal();
}

function toPlan(m) {
  const text = m.text ?? '';
  const plain = findLinks(text).reduceRight((t, l) => t.slice(0, l.index) + t.slice(l.index + l.raw.length), text).trim();
  itemForm(null, {
    title: [...(plain.split('\n')[0] || (m.link ? host(m.link) : 'Ảnh tham khảo'))].slice(0, 120).join(''),
    link: m.link,
    note: m.text,
  });
}

async function deleteMessage(m) {
  if (!confirm('Xoá tin này cho cả nhóm?')) return;
  try {
    await api(`/trips/${state.trip.id}/messages/${m.id}`, { method: 'DELETE' });
    apply({ type: 'message-deleted', data: { id: m.id } });
  } catch (err) { toast(err.message); }
}

/** Phone photos are several MB; shrink to ≤1600px JPEG so each fits in one D1 row (server cap 1.5 MB). */
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = h('canvas', { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  for (const q of [0.82, 0.7, 0.55]) {
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= 1_400_000) return blob;
  }
  throw new Error('Ảnh quá lớn');
}

const MAX_PHOTOS = 10; // server cap per message

function composer() {
  let photos = []; // { blob, url, id? } waiting to be sent; id is set once uploaded, so a retry does not upload twice
  let sending = false;
  const preview = h('div', { class: 'previews', hidden: true });
  const text = h('textarea', { rows: 1, placeholder: 'Dán link, ghi chú hoặc ảnh…', 'aria-label': 'Nội dung tin nhắn', maxlength: 4000 });
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { attach([...file.files]); file.value = ''; } });
  const send = h('button', { class: 'btn primary icon', 'aria-label': 'Gửi', disabled: true, onclick: submit }, icon('send'));
  const sync = () => {
    send.disabled = sending || (!text.value.trim() && !photos.length);
    text.style.height = 'auto';
    text.style.height = `${Math.min(text.scrollHeight + 2, 160)}px`;
  };

  function drawPreview() {
    preview.hidden = !photos.length;
    preview.replaceChildren(...photos.map((p, n) => h('div', { class: 'preview' },
      h('img', { src: p.url, alt: `Ảnh sắp gửi ${n + 1}` }),
      h('button', { class: 'btn icon', 'aria-label': `Bỏ ảnh ${n + 1}`, onclick: () => remove(p) }, icon('x', 'sm')))));
    sync();
  }

  function remove(p) {
    URL.revokeObjectURL(p.url);
    photos = photos.filter((x) => x !== p);
    drawPreview();
  }

  async function attach(files) {
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) toast(`Mỗi tin tối đa ${MAX_PHOTOS} ảnh`);
    for (const f of files.slice(0, Math.max(0, room))) {
      try {
        const blob = await shrink(f);
        photos.push({ blob, url: URL.createObjectURL(blob) });
        drawPreview();
      } catch (err) { toast(err.message || 'Không đọc được ảnh'); }
    }
  }

  async function submit() {
    const body = text.value.trim();
    if (!body && !photos.length) return;
    const author = myName() || (await askName());
    if (!author) return;
    sending = true;
    sync();
    try {
      const tripId = state.trip.id;
      for (const p of photos) {
        p.id ??= (await api(`/trips/${tripId}/images`, { method: 'POST', headers: { 'content-type': p.blob.type }, body: p.blob })).id;
      }
      const msg = await api(`/trips/${tripId}/messages`, {
        method: 'POST',
        json: { author, text: body || null, link: findLinks(body)[0]?.href ?? null, imageIds: photos.map((p) => p.id) },
      });
      text.value = '';
      photos.forEach((p) => URL.revokeObjectURL(p.url));
      photos = [];
      drawPreview();
      apply({ type: 'message', data: msg });
      scrollTo(0, document.body.scrollHeight);
    } catch (err) { toast(err.message); } finally { sending = false; sync(); text.focus(); }
  }

  text.addEventListener('input', sync);
  text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); submit(); }
  });
  text.addEventListener('paste', (e) => {
    const imgs = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (imgs.length) { e.preventDefault(); attach(imgs); }
  });

  return h('div', { class: 'composer' }, h('div', {},
    preview,
    h('div', { class: 'row' },
      h('button', { class: 'btn icon', 'aria-label': 'Đính kèm ảnh', onclick: () => file.click() }, icon('image')),
      file, h('div', { class: 'grow' }, text), send),
    h('div', { class: 'whoami' }, 'Bạn đang là ', h('button', { id: 'whoami', onclick: askName }, myName() || 'chưa đặt tên'))));
}

route();

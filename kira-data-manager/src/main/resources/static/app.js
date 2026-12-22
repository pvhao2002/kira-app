'use strict';
// Read-only viewer. Every value comes from crawled pages, so it is only ever set as text, never as HTML.

const view = document.getElementById('view');
const MARKETS = { hdc: 'Chấp', ou: 'Tài xỉu', corner: 'Phạt góc' };
const SIDES = { hdc: ['Chủ', 'Khách'], ou: ['Tài', 'Xỉu'], corner: ['Tài', 'Xỉu'] };
const DAY_STATUS = { done: 'Xong', failed: 'Lỗi', in_progress: 'Đang crawl', picked: 'Đang crawl', pending: 'Đang chờ' };
const INCIDENTS = { goal: 'Bàn thắng', yellow_card: 'Thẻ vàng', red_card: 'Thẻ đỏ', second_yellow: 'Thẻ vàng thứ hai' };
const ISSUES = { missing_odds: 'Nguồn không có odds', missing_stats: 'Nguồn không có thống kê', cancelled: 'Trận bị huỷ' };
const STATS = { goal: 'Bàn thắng', corner: 'Phạt góc', yellow_card: 'Thẻ vàng', foul: 'Phạm lỗi', offside: 'Việt vị', total_shot: 'Sút', shot_on_target: 'Sút trúng đích' };

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}

async function api(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined));
  const res = await fetch(`${path}?${query}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Máy chủ trả lỗi ${res.status}. Tải lại trang, nếu vẫn lỗi thì xem log của kira-data-manager.`);
  return res.json();
}

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && iso(new Date(s)) === s;
const todayVn = () => iso(new Date(Date.now() + 7 * 3600_000));
const shiftDay = (date, days) => iso(new Date(Date.parse(date) + days * 86_400_000));
const showDate = (date) => date.split('-').reverse().join('/');
const crawlDay = (d) => (d.includes('-') ? d : `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`);
const count = (n) => Number(n).toLocaleString('vi-VN');
/** Match and odds times are stored as Vietnam time. */
const vnTime = (s) => (s ? s.slice(11, 16) : '');
/** Row timestamps are written by the server clock, which is UTC. */
const utcTime = (s) => (s ? new Date(`${s.slice(0, 19)}Z`).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }) : '');
const statusText = (s) => (!s || s === '-' ? 'Chưa đá' : s);

function lineText(market, line) {
  if (line === null || line === undefined) return '–';
  const n = Number(line);
  return (market === 'hdc' && n > 0 ? '+' : '') + String(n).replace('-', '−');
}
const lineCell = (market, line) => h('span', { class: `line${market === 'hdc' && Number(line) < 0 ? ' gives' : ''}` }, lineText(market, line));
const price = (p) => (p === null || p === undefined ? '–' : Number(p).toFixed(2));

const table = (cls, head, rows) => h('table', { class: cls },
  h('thead', null, h('tr', null, head.map(([text, c]) => h('th', { class: c, scope: 'col' }, text)))),
  h('tbody', null, rows));

// ---- calendar ---------------------------------------------------------------------------------------------------
async function calendar(yearText) {
  const thisYear = Number(todayVn().slice(0, 4));
  const latest = yearText ? null : (await api('crawl-dates', { size: 1, sortBy: 'date', sortDir: 'desc' })).content[0];
  const year = Number(yearText) || (latest ? Number(latest.date.slice(0, 4)) : thisYear);

  const load = (page) => api('crawl-dates', { page, size: 100, dateFrom: `${year}-01-01`, dateTo: `${year}-12-31`, sortBy: 'date', sortDir: 'asc' });
  const first = await load(0);
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) => load(i + 1)));
  const days = new Map([first, ...rest].flatMap((p) => p.content).map((d) => [crawlDay(d.date), d]));

  const cells = [h('span', { class: 'head' }), ...Array.from({ length: 31 }, (_, i) => h('span', { class: 'head' }, i + 1))];
  for (let month = 1; month <= 12; month += 1) {
    cells.push(h('span', { class: 'month' }, `Tháng ${month}`));
    for (let day = 1; day <= 31; day += 1) {
      const date = `${year}-${pad(month)}-${pad(day)}`;
      if (!isDate(date)) { cells.push(h('span')); continue; }
      const d = days.get(date);
      const cls = !d ? '' : d.status === 'done' ? 'done' : d.status === 'failed' ? 'failed' : 'busy';
      const label = d ? `${showDate(date)}: ${DAY_STATUS[d.status] ?? d.status}, ${count(d.totalEvents)} trận` : `${showDate(date)}: chưa crawl`;
      cells.push(h('a', { class: `day ${cls}`, href: `#ngay/${date}`, title: label, 'aria-label': label }, d ? d.totalEvents : ''));
    }
  }
  const all = [...days.values()];
  const done = all.filter((d) => d.status === 'done').length;
  const failed = all.filter((d) => d.status === 'failed');
  return [
    h('div', { class: 'bar' },
      h('button', { type: 'button', onclick: () => go(`lich/${year - 1}`) }, `Năm ${year - 1}`),
      h('h2', null, `Năm ${year}`),
      h('button', { type: 'button', onclick: () => go(`lich/${year + 1}`), disabled: year >= thisYear }, `Năm ${year + 1}`)),
    h('p', { class: 'note' }, all.length === 0
      ? `Chưa crawl ngày nào của năm ${year}.`
      : `Đã xong ${count(done)} ngày, lỗi ${count(failed.length)} ngày, tổng ${count(all.reduce((n, d) => n + d.totalEvents, 0))} trận. Số trong ô là số trận, bấm vào để xem.`),
    h('div', { class: 'scroll' }, h('div', { class: 'year' }, cells)),
    h('ul', { class: 'legend' }, [['done', 'Xong'], ['busy', 'Đang chờ hoặc đang crawl'], ['failed', 'Lỗi'], ['', 'Chưa crawl']]
      .map(([cls, text]) => h('li', null, h('span', { class: `day ${cls}` }), text))),
    failed.length === 0 ? null : [h('h3', null, 'Ngày bị lỗi'), h('div', { class: 'scroll' }, table('', [['Ngày'], ['Lý do'], ['Cập nhật lúc']], failed.map((d) => h('tr', null,
      h('td', null, h('a', { href: `#ngay/${crawlDay(d.date)}` }, showDate(crawlDay(d.date)))),
      h('td', null, d.message ?? 'Không ghi lý do'),
      h('td', null, utcTime(d.updatedAt))))))],
  ];
}

// ---- matches of one day -----------------------------------------------------------------------------------------
function oddsCell(market, odds) {
  const section = odds?.[market];
  const shown = section?.pre ?? section?.open;
  if (!shown) return h('td', { class: 'missing' }, '–');
  return h('td', null, h('div', { class: 'odds', title: section.pre ? 'Odds trước trận' : 'Odds mở kèo' },
    lineCell(market, shown.line), h('span', null, price(shown.priceA)), h('span', null, price(shown.priceB))));
}

async function matches(dateText, pageText, league = '', q = '') {
  let date = dateText;
  if (!date || !isDate(date)) {
    const latest = (await api('crawl-dates', { size: 1, status: 'done', sortBy: 'date', sortDir: 'desc' })).content[0];
    date = latest ? crawlDay(latest.date) : todayVn();
  }
  const page = Math.max(0, Number.parseInt(pageText, 10) - 1 || 0);
  const data = await api('events/history', { date, page, size: 50, league, q });
  const open = (d, p = 0, l = league, t = q) => go(['ngay', d, p + 1, l, t].map(encodeURIComponent).join('/').replace(/\/+$/, ''));
  const dateInput = h('input', { type: 'date', name: 'date', value: date, onchange: (e) => e.target.value && open(e.target.value) });

  return [
    h('form', { class: 'bar', onsubmit: (e) => { e.preventDefault(); open(date, 0, e.target.league.value.trim(), e.target.q.value.trim()); } },
      h('button', { type: 'button', onclick: () => open(shiftDay(date, -1)) }, 'Ngày trước'),
      h('label', null, 'Ngày đá (giờ Việt Nam)', dateInput),
      h('button', { type: 'button', onclick: () => open(shiftDay(date, 1)) }, 'Ngày sau'),
      h('label', null, 'Giải', h('input', { name: 'league', value: league })),
      h('label', null, 'Đội', h('input', { name: 'q', value: q })),
      h('button', null, 'Tìm')),
    h('p', { class: 'note' }, data.totalElements === 0
      ? `Không có trận nào ngày ${showDate(date)}${league || q ? ' khớp với ô tìm. Xoá ô tìm để xem cả ngày.' : '. Xem Lịch crawl để biết ngày nào đã có data.'}`
      : `${count(data.totalElements)} trận ngày ${showDate(date)}. Cột odds hiện kèo trước trận: kèo, giá chủ hoặc tài, giá khách hoặc xỉu.`),
    data.totalElements === 0 ? null : h('div', { class: 'scroll' }, table('wide',
      [['Giờ'], ['Giải'], ['Trận'], ['Tỉ số', 'mid'], ['Trạng thái'], ...Object.values(MARKETS).map((m) => [m])],
      data.content.map((m) => h('tr', null,
        h('td', null, vnTime(m.eventDate)),
        h('td', null, m.leagueName ?? h('span', { class: 'missing' }, 'Thiếu giải')),
        h('td', null, h('a', { class: 'teams', href: `#tran/${m.eventId}` }, m.homeTeam && m.awayTeam ? `${m.homeTeam} – ${m.awayTeam}` : m.eventName ?? `Trận ${m.eventId}`)),
        h('td', { class: 'mid score' }, m.ftGoalStr ?? h('span', { class: 'missing' }, '–')),
        h('td', null, statusText(m.status)),
        Object.keys(MARKETS).map((k) => oddsCell(k, m.odds)))))),
    data.totalPages > 1 ? h('div', { class: 'pager' },
      h('button', { type: 'button', disabled: page === 0, onclick: () => open(date, page - 1) }, 'Trang trước'),
      `Trang ${page + 1} / ${data.totalPages}`,
      h('button', { type: 'button', disabled: page + 1 >= data.totalPages, onclick: () => open(date, page + 1) }, 'Trang sau')) : null,
  ];
}

// ---- one match --------------------------------------------------------------------------------------------------
function timelineTable(market, rows) {
  if (rows.length === 0) return h('p', { class: 'note' }, `Chưa có lịch sử odds ${MARKETS[market].toLowerCase()} của trận này.`);
  return h('div', { class: 'timeline', tabindex: 0 }, table('',
    [['Thời gian'], ['Phút', 'mid'], ['Tỉ số', 'mid'], ['Kèo', 'num'], [SIDES[market][0], 'num'], [SIDES[market][1], 'num']],
    rows.map((r, i) => h('tr', { class: i > 0 && rows[i - 1].line !== r.line ? 'moved' : null },
      h('td', null, r.crawledAt ? `${showDate(r.crawledAt.slice(0, 10))} ${vnTime(r.crawledAt)}` : '–'),
      h('td', { class: 'mid' }, r.matchMinute || 'Trước trận'),
      h('td', { class: 'mid' }, r.score ?? '–'),
      h('td', { class: 'num' }, lineCell(market, r.line)),
      h('td', { class: 'num' }, price(r.priceA)),
      h('td', { class: 'num' }, price(r.priceB))))));
}

async function match(id) {
  const [data, timeline] = /^\d{1,18}$/.test(id ?? '')
    ? await Promise.all([api(`events/history/${id}`), api(`events/history/${id}/odds-timeline`)]) : [null];
  if (!data) return [h('h2', null, 'Không có trận này'), h('p', { class: 'note' }, h('a', { href: '#ngay' }, 'Xem trận theo ngày'))];
  const m = data.event;
  const r = data.result;
  const pair = (half, key) => {
    const [a, b] = [r?.[`${half}_home_${key}`], r?.[`${half}_away_${key}`]];
    return a === null && b === null ? '–' : `${a ?? '–'} : ${b ?? '–'}`;
  };
  const sections = Object.keys(MARKETS).filter((k) => m.odds?.[k]);

  const box = h('div');
  const buttons = Object.entries(MARKETS).map(([key, name]) => {
    const rows = timeline.data.filter((t) => t.market === key);
    return h('button', { type: 'button', 'aria-pressed': 'false', onclick: (e) => {
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      box.replaceChildren(timelineTable(key, rows));
    } }, `${name} (${count(rows.length)})`);
  });
  buttons[0].click();

  return [
    h('p', { class: 'note' }, h('a', { href: `#ngay/${m.eventDate.slice(0, 10)}` }, `Các trận ngày ${showDate(m.eventDate.slice(0, 10))}`)),
    h('div', { class: 'match' }, h('h2', null, m.homeTeam ?? m.eventName ?? `Trận ${m.eventId}`), h('span', { class: 'score' }, m.ftGoalStr ?? '–'), h('h2', null, m.awayTeam ?? '')),
    h('p', { class: 'note' }, `${m.leagueName ?? 'Thiếu giải'}, ${vnTime(m.eventDate)} ngày ${showDate(m.eventDate.slice(0, 10))}, trạng thái ${statusText(m.status)}, mã ${m.eventId}. `,
      /^https?:\/\//.test(m.link ?? '') ? h('a', { href: m.link, target: '_blank', rel: 'noopener noreferrer' }, 'Mở trên AiScore') : null),
    data.issues.map((i) => h('p', { class: 'error' }, ISSUES[i.issue_type] ?? i.issue_type)),
    data.failures.map((f) => h('p', { class: 'error' }, `Crawl lỗi (${f.type}): ${f.message ?? 'không ghi lý do'}`)),
    h('div', { class: 'columns' },
      h('section', null, h('h3', null, 'Thống kê'), r
        ? table('', [['Chủ : Khách'], ['Hiệp 1', 'mid'], ['Cả trận', 'mid']], Object.entries(STATS).map(([key, name]) => h('tr', null,
          h('td', null, name), h('td', { class: 'mid' }, pair('ht', key)), h('td', { class: 'mid' }, pair('ft', key)))))
        : h('p', { class: 'note' }, 'Chưa có kết quả.')),
      h('section', null, h('h3', null, 'Bàn thắng và thẻ'), data.incidents.length
        ? table('', [['Phút', 'num'], ['Loại'], ['Đội'], ['Cầu thủ']], data.incidents.map((i) => h('tr', null,
          h('td', { class: 'num' }, i.minute_display ?? i.minute),
          h('td', null, (INCIDENTS[i.incident_type] ?? i.incident_type) + (i.is_penalty ? ' (penalty)' : '') + (i.is_own_goal ? ' (phản lưới)' : '')),
          h('td', null, i.team_side === 'home' ? 'Chủ' : 'Khách'),
          h('td', null, i.player_name ?? '–'))))
        : h('p', { class: 'note' }, 'Chưa có bàn thắng hay thẻ nào.')),
      h('section', null, h('h3', null, 'Odds'), sections.length
        ? table('', [['Loại'], ['Lúc'], ['Kèo', 'num'], ['Chủ / Tài', 'num'], ['Khách / Xỉu', 'num']], sections.flatMap((k) =>
          [['open', 'Mở kèo'], ['pre', 'Trước trận'], ['ht', 'Giữa trận']].filter(([t]) => m.odds[k][t]).map(([t, name]) => h('tr', null,
            h('td', null, MARKETS[k]), h('td', null, name), h('td', { class: 'num' }, lineCell(k, m.odds[k][t].line)),
            h('td', { class: 'num' }, price(m.odds[k][t].priceA)), h('td', { class: 'num' }, price(m.odds[k][t].priceB))))))
        : h('p', { class: 'note' }, 'Chưa có odds.'))),
    h('h3', null, 'Lịch sử odds'),
    h('div', { class: 'markets' }, buttons), box,
  ];
}

// ---- failed matches ---------------------------------------------------------------------------------------------
async function failures(pageText) {
  const page = Math.max(0, Number.parseInt(pageText, 10) - 1 || 0);
  const data = await api('event-crawl-failed', { page, size: 50, sortBy: 'created_at', sortDir: 'desc' });
  if (data.totalElements === 0) return [h('h2', null, 'Trận crawl lỗi'), h('p', { class: 'note' }, 'Không có trận nào bị lỗi.')];
  return [
    h('h2', null, 'Trận crawl lỗi'),
    h('p', { class: 'note' }, `${count(data.totalElements)} lỗi, mới nhất ở trên.`),
    h('div', { class: 'scroll' }, table('wide', [['Trận'], ['Ngày đá'], ['Loại'], ['Lý do'], ['Lúc lỗi']], data.content.map((f) => h('tr', null,
      h('td', null, h('a', { class: 'teams', href: `#tran/${f.eventId}` }, f.eventName ?? `Trận ${f.eventId}`)),
      h('td', null, f.eventDate ? showDate(f.eventDate.slice(0, 10)) : '–'),
      h('td', null, f.type), h('td', null, f.message ?? ''), h('td', null, utcTime(f.createdAt)))))),
    data.totalPages > 1 ? h('div', { class: 'pager' },
      h('button', { type: 'button', disabled: page === 0, onclick: () => go(`loi/${page}`) }, 'Trang trước'),
      `Trang ${page + 1} / ${data.totalPages}`,
      h('button', { type: 'button', disabled: page + 1 >= data.totalPages, onclick: () => go(`loi/${page + 2}`) }, 'Trang sau')) : null,
  ];
}

// ---- routing ----------------------------------------------------------------------------------------------------
const go = (hash) => { location.hash = hash; };
let current = 0;

async function render() {
  const [name, ...args] = location.hash.slice(1).split('/').map(decodeURIComponent);
  const screens = { lich: calendar, ngay: matches, tran: match, loi: failures };
  const tab = Object.hasOwn(screens, name) ? name : 'lich';
  document.querySelectorAll('nav a').forEach((a) => {
    if (a.dataset.tab === (tab === 'tran' ? 'ngay' : tab)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const mine = ++current;
  view.setAttribute('aria-busy', 'true');
  let content;
  try {
    content = await screens[tab](...args);
  } catch (e) {
    content = [h('p', { class: 'error' }, e instanceof TypeError ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.' : e.message)];
  }
  if (mine !== current) return; // a newer screen was opened while this one was loading
  view.replaceChildren(...content.flat(2).filter(Boolean));
  view.removeAttribute('aria-busy');
  window.scrollTo(0, 0);
}

addEventListener('hashchange', render);
render();

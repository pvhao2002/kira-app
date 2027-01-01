'use strict';
// What the two pages share. Everything typed or sent by a machine is only ever set as text, never as HTML.

const REFRESH_MS = 4000;
const VN_TIME = { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' };
const $ = (id) => document.getElementById(id);
const form = $('new');
const count = (n) => Number(n).toLocaleString('vi-VN');

async function api(path, method = 'GET', body = undefined, headers = {}) {
  let res;
  try {
    res = await fetch(`api/${path}`, {
      method, headers: { 'X-Kira-Tts': '1', 'Content-Type': 'application/json', ...headers },
      body: body && (body instanceof Blob ? body : JSON.stringify(body)),
    });
  } catch {
    throw new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
  }
  if (res.status === 401) { signIn(); throw new Error('Hết phiên đăng nhập.'); }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? `Máy chủ trả lỗi ${res.status}. Thử lại sau ít phút.`);
  return data;
}

// The session ended, maybe in the middle of typing: what was typed waits in this tab until the page is back.
const typed = () => [...form.querySelectorAll('textarea, input')];
function signIn() {
  if (typed().some((el) => el.type !== 'radio' && el.value)) {
    sessionStorage.setItem(`draft ${location.pathname}`, JSON.stringify(typed().map((el) => el.value)));
  }
  sessionStorage.setItem('back', location.pathname);
  location.replace('/login');
}
const draft = JSON.parse(sessionStorage.getItem(`draft ${location.pathname}`) ?? '[]');
typed().forEach((el, i) => { if (draft[i]) el.value = draft[i]; });
sessionStorage.removeItem(`draft ${location.pathname}`);

$('leave').addEventListener('click', async () => {
  try {
    await api('logout', 'POST');
    location.replace('/login');
  } catch (e) { say(e.message, true); }
});

function say(text, failed = false) {
  $('said').textContent = text;
  $('said').className = failed ? 'error' : '';
}

function button(text, tell, onclick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = text;
  el.addEventListener('click', async () => {
    el.disabled = true;
    tell('');
    try { await onclick(); } catch (e) { tell(e.message); } finally { el.disabled = false; }
  });
  return el;
}

function showMachines(workers) {
  const on = workers.filter((w) => w.online).map((w) => w.name);
  const off = workers.filter((w) => !w.online).map((w) => `${w.name} (${w.last_seen
    ? `từ ${new Date(w.last_seen * 1000).toLocaleString('vi-VN', VN_TIME)}` : 'chưa kết nối lần nào'})`);
  $('machines').textContent = (on.length ? `Máy đang chạy: ${on.join(', ')}.` : 'Không có máy nào đang chạy, việc mới sẽ nằm chờ.')
    + (off.length ? ` Mất kết nối: ${off.join(', ')}.` : '');
}

// The list under the form: asks again every few seconds while someone is looking.
function listing(path, size, show) {
  let page = 0;
  let latest = 0;
  let timer;

  async function refresh() {
    clearTimeout(timer);
    const mine = ++latest;
    try {
      const data = await api(`${path}?page=${page}`);
      if (mine !== latest) return; // a newer answer is on its way
      const pages = Math.max(1, Math.ceil(data.total / size));
      if (page >= pages) { page = pages - 1; refresh(); return; }
      show(data.items);
      showMachines(data.workers);
      $('empty').hidden = data.total > 0;
      $(path).hidden = data.total === 0;
      $('pager').hidden = pages === 1;
      $('page').textContent = `Trang ${page + 1} / ${pages}`;
      $('newer').disabled = page === 0;
      $('older').disabled = page + 1 >= pages;
    } catch {
      if (mine !== latest) return;
      $('machines').textContent = 'Mất kết nối với máy chủ, đang thử lại. Danh sách dưới đây có thể đã cũ.';
    }
    if (!document.hidden) timer = setTimeout(refresh, REFRESH_MS);
  }
  const go = (to) => { page = Math.max(0, to); return refresh(); };
  $('newer').addEventListener('click', () => go(page - 1));
  $('older').addEventListener('click', () => go(page + 1));
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else refresh(); });
  // Back after signing out: the browser may show this page as it was left. Not a reload, that would lose what was typed.
  window.addEventListener('pageshow', (e) => { if (e.persisted) refresh(); });
  return { refresh, first: () => go(0) };
}

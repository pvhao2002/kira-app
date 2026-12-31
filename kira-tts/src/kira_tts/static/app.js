'use strict';
// Titles and errors come from what was pasted, so they are only ever set as text, never as HTML.

const MAX_CHARS = 10_000;
const CHARS_PER_SECOND = 17; // measured with the voice Mai Anh
const PAGE_SIZE = 20;
const REFRESH_MS = 4000;
const VN_TIME = { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' };
const $ = (id) => document.getElementById(id);
const form = $('new');
const count = (n) => Number(n).toLocaleString('vi-VN');

async function api(path, method = 'GET', body = undefined) {
  let res;
  try {
    res = await fetch(`api/${path}`, {
      method, headers: { 'X-Kira-Tts': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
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
function signIn() {
  if (form.text.value) sessionStorage.setItem('draft', JSON.stringify([form.text.value, form.title.value]));
  location.replace('/login');
}

$('leave').addEventListener('click', async () => {
  try {
    await api('logout', 'POST');
    location.replace('/login');
  } catch (e) { say(e.message, true); }
});

// Back after signing out: the browser may show this page as it was left. Not a reload, that would lose what was typed.
window.addEventListener('pageshow', (e) => { if (e.persisted) refresh(); });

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

function length(seconds) {
  const s = Math.max(1, Math.round(seconds));
  return s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút${s % 60 ? ` ${s % 60} giây` : ''}`;
}

// ---- new job ----------------------------------------------------------------------------------------------------
let sending = false;

function measure() {
  const chars = [...form.text.value.normalize('NFC').trim()].length;
  const about = chars / CHARS_PER_SECOND;
  $('count').textContent = `${count(chars)} / ${count(MAX_CHARS)} ký tự${chars ? `, khoảng ${about < 60 ? length(about) : `${Math.round(about / 60)} phút`} audio` : ''}`;
  $('count').classList.toggle('error', chars > MAX_CHARS);
  $('create').disabled = sending || chars === 0 || chars > MAX_CHARS;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  sending = true;
  measure();
  say('Đang gửi…');
  try {
    await api('jobs', 'POST', { text: form.text.value, voice: form.voice.value, title: form.title.value });
    form.text.value = '';
    form.title.value = '';
    say('Đã xếp vào hàng đợi. Đóng trang này thì máy vẫn đọc tiếp.');
    page = 0;
    refresh();
  } catch (error) {
    say(error.message, true);
  } finally {
    sending = false;
    measure();
  }
});
form.text.addEventListener('input', measure);

// ---- voices -----------------------------------------------------------------------------------------------------
const sample = new Audio();
const showSample = () => { $('sample').textContent = sample.paused ? 'Nghe thử giọng' : 'Dừng nghe thử'; };
['play', 'pause', 'ended'].forEach((name) => sample.addEventListener(name, showSample));

$('sample').addEventListener('click', () => {
  if (!sample.paused) { sample.pause(); return; }
  player.pause();
  sample.src = `voices/${form.voice.selectedOptions[0].dataset.sample}.mp3`;
  sample.play().catch((e) => { if (e.name !== 'AbortError') say('Không phát được giọng này. Thử lại hoặc chọn giọng khác.', true); });
});

async function loadVoices() {
  const voices = await (await fetch('voices.json')).json();
  form.voice.replaceChildren(...voices.map((v) => {
    const option = new Option(`${v.name} (${v.note})`, v.name);
    option.dataset.sample = v.sample;
    return option;
  }));
  const last = localStorage.getItem('voice');
  if (voices.some((v) => v.name === last)) form.voice.value = last;
  form.voice.addEventListener('change', () => { sample.pause(); localStorage.setItem('voice', form.voice.value); });
}

// ---- jobs -------------------------------------------------------------------------------------------------------
const rows = new Map(); // id -> row; a row stays the same element, so listening and keyboard focus survive a refresh
const player = document.createElement('audio');
player.controls = true;
let tellPlayer = () => {};
player.addEventListener('error', () => { if (player.getAttribute('src')) tellPlayer('Không phát được. Bấm Nghe để lấy lại đường dẫn.'); });
player.addEventListener('play', () => sample.pause());

function stateText(job) {
  switch (job.state) {
    case 'waiting': return 'Đang chờ';
    case 'reading': return `Đang đọc ${job.done}/${job.total}`;
    case 'pushing': return job.error ? `Đang đẩy lên. ${job.error} Máy sẽ tự thử lại.` : 'Đang đẩy lên';
    case 'done': return `Xong, dài ${length(job.seconds)}`;
    case 'deleting': return job.error ? `Đang xoá. ${job.error} Máy sẽ tự thử lại.` : 'Đang xoá';
    default: return `Lỗi: ${job.error}`;
  }
}

function makeRow(id) {
  const el = document.createElement('li');
  const part = (cls) => { const d = document.createElement('div'); d.className = cls; el.append(d); return d; };
  const row = { el, title: part('title'), about: part('about'), state: part('state'), said: part('said error'), actions: part('actions') };
  row.said.setAttribute('role', 'status');
  const tell = (text) => { row.said.textContent = text; }; // beside the button, where the owner is looking
  row.text = document.createElement('span');
  row.progress = document.createElement('progress');
  row.progress.setAttribute('aria-label', 'Đã đọc');
  row.state.append(row.text, row.progress);
  row.listen = button('Nghe', tell, async () => {
    const { url } = await api(`jobs/${id}/audio`);
    tellPlayer = tell;
    player.src = url;
    el.append(player);
    await player.play().catch((e) => { if (e.name === 'NotAllowedError') return; if (e.name !== 'AbortError') throw new Error('Không phát được. Bấm Nghe để thử lại.'); });
  });
  row.download = button('Tải', tell, async () => { location.assign((await api(`jobs/${id}/audio?download=1`)).url); });
  row.retry = button('Thử lại', tell, async () => { await api(`jobs/${id}/retry`, 'POST'); await refresh(); });
  row.remove = button('Xoá', tell, async () => {
    if (!confirm('Xoá bài này và file trên Hugging Face?')) return;
    await api(`jobs/${id}`, 'DELETE');
    await refresh();
  });
  row.actions.append(row.listen, row.download, row.retry, row.remove);
  return row;
}

function fill(row, job) {
  row.title.textContent = job.title;
  row.about.textContent = `${job.voice}, ${new Date(job.created_at * 1000).toLocaleString('vi-VN', VN_TIME)}`;
  const text = stateText(job);
  if (row.text.textContent !== text) row.text.textContent = text;
  row.state.classList.toggle('error', job.state === 'error');
  row.progress.hidden = job.state !== 'reading';
  row.progress.max = job.total;
  row.progress.value = job.done;
  row.listen.hidden = row.download.hidden = job.state !== 'done';
  row.retry.hidden = job.state !== 'error';
  row.remove.hidden = job.state === 'deleting';
  for (const b of row.actions.children) b.setAttribute('aria-label', `${b.textContent}: ${job.title}`);
}

function showJobs(jobs) {
  const list = $('jobs');
  const wanted = new Set(jobs.map((j) => j.id));
  for (const [id, row] of rows) if (!wanted.has(id)) { row.el.remove(); rows.delete(id); }
  if (!player.isConnected) player.pause();
  jobs.forEach((job, i) => {
    if (!rows.has(job.id)) rows.set(job.id, makeRow(job.id));
    const row = rows.get(job.id);
    fill(row, job);
    if (list.children[i] !== row.el) list.insertBefore(row.el, list.children[i] ?? null);
  });
}

function showMachines(workers) {
  const on = workers.filter((w) => w.online).map((w) => w.name);
  const off = workers.filter((w) => !w.online).map((w) => `${w.name} (${w.last_seen
    ? `từ ${new Date(w.last_seen * 1000).toLocaleString('vi-VN', VN_TIME)}` : 'chưa kết nối lần nào'})`);
  $('machines').textContent = (on.length ? `Máy đang chạy: ${on.join(', ')}.` : 'Không có máy nào đang chạy, bài mới sẽ nằm chờ.')
    + (off.length ? ` Mất kết nối: ${off.join(', ')}.` : '');
}

let page = 0;
let latest = 0;
let timer;

async function refresh() {
  clearTimeout(timer);
  const mine = ++latest;
  try {
    const data = await api(`jobs?page=${page}`);
    if (mine !== latest) return; // a newer answer is on its way
    const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
    if (page >= pages) { page = pages - 1; refresh(); return; }
    showJobs(data.items);
    showMachines(data.workers);
    $('empty').hidden = data.total > 0;
    $('jobs').hidden = data.total === 0;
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
$('newer').addEventListener('click', () => { page = Math.max(0, page - 1); refresh(); });
$('older').addEventListener('click', () => { page += 1; refresh(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else refresh(); });

const draft = JSON.parse(sessionStorage.getItem('draft') ?? 'null');
if (draft) [form.text.value, form.title.value] = draft;
sessionStorage.removeItem('draft');

loadVoices().catch(() => say('Không tải được danh sách giọng. Tải lại trang.', true));
measure();
refresh();

'use strict';
// Titles and errors come from what was pasted, so they are only ever set as text, never as HTML.

const MAX_CHARS = 10_000;
const CHARS_PER_SECOND = 17; // measured with the voice Mai Anh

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
    await api('jobs', 'POST', { text: form.text.value, title: form.title.value, ...chosenVoice() });
    form.text.value = '';
    form.title.value = '';
    say('Đã xếp vào hàng đợi. Đóng trang này thì máy vẫn đọc tiếp.');
    list.first();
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
  sample.src = form.voice.selectedOptions[0].dataset.sample;
  sample.play().catch((e) => { if (e.name !== 'AbortError') say('Không phát được giọng này. Thử lại hoặc chọn giọng khác.', true); });
});

const OWN = 'own:'; // in front of the id of a voice the owner added
const chosenVoice = () => (form.voice.value.startsWith(OWN)
  ? { voice: '', clip: form.voice.value.slice(OWN.length) } : { voice: form.voice.value });
const keepVoice = () => localStorage.setItem('voice', form.voice.value);
form.voice.addEventListener('change', () => { sample.pause(); keepVoice(); });

function voiceOption(text, value, file) {
  const option = new Option(text, value);
  option.dataset.sample = file;
  return option;
}

async function loadVoices(choose = localStorage.getItem('voice')) {
  const [own, voices] = await Promise.all([api('voices'), fetch('voices.json').then((res) => res.json())]);
  const group = (label, options) => {
    const el = document.createElement('optgroup');
    el.label = label;
    el.append(...options);
    return el;
  };
  const ready = voices.map((v) => voiceOption(`${v.name} (${v.note})`, v.name, `voices/${v.sample}.mp3`));
  form.voice.replaceChildren(...(own.length ? [
    group('Giọng của tôi', own.map((v) => voiceOption(v.name, OWN + v.id, `api/voices/${v.id}/clip`))),
    group('Giọng có sẵn', ready)] : ready));
  form.voice.value = [...form.voice.options].some((o) => o.value === choose) ? choose : voices[0].name;
  return own;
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
  row.retry = button('Thử lại', tell, async () => { await api(`jobs/${id}/retry`, 'POST'); await list.refresh(); });
  row.remove = button('Xoá', tell, async () => {
    if (!confirm('Xoá bài này và file trên Hugging Face?')) return;
    await api(`jobs/${id}`, 'DELETE');
    await list.refresh();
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
  const box = $('jobs');
  const wanted = new Set(jobs.map((j) => j.id));
  for (const [id, row] of rows) if (!wanted.has(id)) { row.el.remove(); rows.delete(id); }
  if (!player.isConnected) player.pause();
  jobs.forEach((job, i) => {
    if (!rows.has(job.id)) rows.set(job.id, makeRow(job.id));
    const row = rows.get(job.id);
    fill(row, job);
    if (box.children[i] !== row.el) box.insertBefore(row.el, box.children[i] ?? null);
  });
}

const list = listing('jobs', 20, showJobs);

loadVoices().then(showOwnVoices).catch(() => say('Không tải được danh sách giọng. Tải lại trang.', true));
measure();
list.refresh();

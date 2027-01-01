'use strict';

const MAX_CHARS = 2000;
const MAX_FILES = 12;
const MAX_FILE = 200 * 2 ** 20;
const PIECE = 900_000; // nginx takes no more than 1 MB at once
const PHOTO_SIDE = 2160; // twice the width of the video, for the slow zoom
const CHARS_PER_SECOND = 17; // measured with the voice Mai Anh

// ---- photos and clips ---------------------------------------------------------------------------------------------
let files = []; // {name, blob, el}, in the order in which they are shown
let sending = false;

/** A photo is made smaller here, which also turns it upright and leaves the place where it was taken behind. */
async function photo(file) {
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error(`Trình duyệt không mở được ảnh ${file.name}. Đổi sang JPG hoặc PNG, hoặc thử Safari.`);
  }
  const draw = (side) => {
    const scale = Math.min(1, side / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff'; // JPEG knows no transparency
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const blob = await new Promise((done) => { draw(PHOTO_SIDE).toBlob(done, 'image/jpeg', 0.9); });
  const small = draw(400);
  image.close();
  if (!blob) throw new Error(`Không đọc được ảnh ${file.name}.`);
  return { blob, small };
}

async function add(chosen) {
  const wrong = [];
  say('Đang mở file…');
  for (const file of chosen) {
    try {
      if (files.length >= MAX_FILES) throw new Error(`Tối đa ${MAX_FILES} ảnh và clip.`);
      if (file.size > MAX_FILE) throw new Error(`${file.name} nặng quá ${MAX_FILE / 2 ** 20} MB. Cắt ngắn lại rồi thử.`);
      const clip = file.type.startsWith('video/');
      if (!clip && !file.type.startsWith('image/')) throw new Error(`${file.name} không phải ảnh hay clip.`);
      const { blob, small } = clip ? { blob: file } : await photo(file);
      files.push(tile(file.name, blob, small));
    } catch (e) { wrong.push(e.message); }
  }
  say([...new Set(wrong)].join(' '), wrong.length > 0);
  showFiles();
}

function tile(name, blob, small) {
  const el = document.createElement('li');
  const shot = document.createElement('div');
  const number = document.createElement('b');
  const words = document.createElement('span');
  shot.className = 'shot';
  words.textContent = `Clip: ${name}`;
  shot.append(small ?? words, number);
  if (small) { small.setAttribute('role', 'img'); small.setAttribute('aria-label', name); }
  const item = { name, blob, el, number };
  const move = (by) => () => {
    const at = files.indexOf(item);
    files.splice(at, 1);
    if (by) files.splice(at + by, 0, item);
    showFiles();
    if (!by) (files[Math.min(at, files.length - 1)]?.remove ?? $('choose')).focus();
    else if (document.activeElement === document.body || document.activeElement?.disabled) item.remove.focus();
  };
  const smallButton = (text, label, by) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', `${label}: ${name}`);
    b.title = label;
    b.addEventListener('click', move(by));
    return b;
  };
  item.earlier = smallButton('←', 'Lên trước', -1);
  item.remove = smallButton('✕', 'Bỏ ra', 0);
  item.later = smallButton('→', 'Ra sau', 1);
  const row = document.createElement('div');
  row.className = 'move';
  row.append(item.earlier, item.remove, item.later);
  el.append(shot, row);
  return item;
}

function showFiles() {
  files.forEach((f, i) => {
    f.number.textContent = i + 1;
    f.earlier.disabled = sending || i === 0;
    f.later.disabled = sending || i === files.length - 1;
    f.remove.disabled = sending;
  });
  const wanted = files.map((f) => f.el);
  if (wanted.length !== $('files').children.length || wanted.some((el, i) => $('files').children[i] !== el)) $('files').replaceChildren(...wanted);
  $('choose').disabled = sending || files.length >= MAX_FILES;
  measure();
}

$('choose').addEventListener('click', () => $('picker').click());
$('picker').addEventListener('change', async () => {
  const chosen = [...$('picker').files];
  $('picker').value = ''; // so the same file can be chosen again
  await add(chosen);
});
const holdsFiles = (e) => !sending && e.dataTransfer?.types.includes('Files');
document.addEventListener('dragover', (e) => { if (holdsFiles(e)) { e.preventDefault(); form.classList.add('over'); } });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) form.classList.remove('over'); });
document.addEventListener('drop', (e) => {
  form.classList.remove('over');
  if (holdsFiles(e)) { e.preventDefault(); add([...e.dataTransfer.files]); }
});

// ---- new video ----------------------------------------------------------------------------------------------------
function length(seconds) {
  const s = Math.max(1, Math.round(seconds));
  return s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút${s % 60 ? ` ${s % 60} giây` : ''}`;
}

function measure() {
  const chars = [...form.text.value.normalize('NFC').trim()].length;
  $('count').textContent = `${count(chars)} / ${count(MAX_CHARS)} ký tự${chars ? `, video khoảng ${length(chars / CHARS_PER_SECOND)}` : ''}`;
  $('count').classList.toggle('error', chars > MAX_CHARS);
  $('create').disabled = sending || chars === 0 || chars > MAX_CHARS || files.length === 0;
}

async function send(file, tell) {
  const { id } = await api('uploads', 'POST');
  for (let at = 0; at < file.blob.size; at += PIECE) {
    tell(at / file.blob.size);
    const piece = file.blob.slice(at, at + PIECE);
    for (let n = 1; ; n += 1) {
      try {
        await api(`uploads/${id}?at=${at}`, 'PUT', piece, { 'Content-Type': 'application/octet-stream' });
        break;
      } catch (e) {
        if (n === 3) throw e;
        await new Promise((done) => { setTimeout(done, n * 1500); });
      }
    }
  }
  return id;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  sending = true;
  showFiles();
  const wanted = { text: form.text.value, title: form.title.value, ...chosenVoice() }; // as it is now; sending can take a while
  try {
    const ids = [];
    for (const [i, file] of files.entries()) {
      ids.push(await send(file, (part) => say(`Đang gửi file ${i + 1}/${files.length}, ${Math.round(part * 100)}%. Giữ trang này mở.`)));
    }
    await api('videos', 'POST', { ...wanted, files: ids });
    say('Đã xếp vào hàng đợi. Đóng trang này được rồi. Muốn bản khác thì sửa lời hoặc đổi ảnh rồi bấm Tạo video lần nữa.');
    list.first();
  } catch (error) {
    say(error.message, true);
  } finally {
    sending = false;
    showFiles();
  }
});
form.text.addEventListener('input', measure);
window.addEventListener('beforeunload', (e) => { if (sending) e.preventDefault(); });

// ---- videos -------------------------------------------------------------------------------------------------------
const cards = new Map(); // id -> card; a card stays the same element, so a video goes on playing through a refresh

function stateText(v) {
  switch (v.state) {
    case 'waiting': return 'Đang chờ máy đọc';
    case 'reading': return `Đang đọc câu ${Math.min(v.done + 1, v.total)}/${v.total}`;
    case 'rendering': return v.done ? `Đang ghép, xong cảnh ${v.done}/${v.total}` : 'Chờ ghép video';
    case 'pushing': return v.error ? `Đang đẩy lên. ${v.error} Máy sẽ tự thử lại.` : 'Đang đẩy lên';
    case 'done': return `Xong, dài ${length(v.seconds)}`;
    case 'deleting': return v.error ? `Đang xoá. ${v.error} Máy sẽ tự thử lại.` : 'Đang xoá';
    default: return `Lỗi: ${v.error}`;
  }
}

function makeCard(id) {
  const el = document.createElement('li');
  const part = (cls, tag = 'div') => { const d = document.createElement(tag); d.className = cls; el.append(d); return d; };
  const card = { el, frame: part('frame', 'button'), words: part('words'), about: part('about'), state: part('state'), said: part('said error'), actions: part('actions') };
  card.said.setAttribute('role', 'status');
  const tell = (text) => { card.said.textContent = text; }; // beside the button, where the owner is looking
  card.frame.type = 'button';
  card.waiting = document.createElement('span');
  card.frame.append(card.waiting);
  const play = async () => {
    const { url } = await api(`videos/${id}/file`);
    const box = document.createElement('div'); // a player inside a button could not be used
    const player = document.createElement('video');
    box.className = 'frame ready';
    player.controls = player.playsInline = true;
    player.poster = card.img?.src ?? '';
    player.addEventListener('play', () => {
      sample.pause();
      document.querySelectorAll('video').forEach((other) => { if (other !== player) other.pause(); });
    });
    player.addEventListener('error', () => { box.replaceWith(card.frame); tell('Không phát được. Bấm vào ảnh để thử lại, hoặc bấm Tải.'); });
    player.src = url;
    box.append(player);
    card.frame.replaceWith(box);
    player.focus();
    await player.play().catch((e) => { if (!['AbortError', 'NotAllowedError', 'NotSupportedError'].includes(e.name)) throw e; });
  };
  card.frame.addEventListener('click', () => { tell(''); play().catch((e) => tell(e.message)); });
  card.download = button('Tải', tell, async () => { location.assign((await api(`videos/${id}/file?download=1`)).url); });
  card.retry = button('Thử lại', tell, async () => { await api(`videos/${id}/retry`, 'POST'); await list.refresh(); });
  card.remove = button('Xoá', tell, async () => {
    if (!confirm('Xoá video này, cả trên Hugging Face?')) return;
    await api(`videos/${id}`, 'DELETE');
    await list.refresh();
  });
  card.actions.append(card.download, card.retry, card.remove);
  return card;
}

function fill(card, v) {
  card.words.textContent = card.words.title = v.title;
  card.about.textContent = `${v.voice}, ${new Date(v.created_at * 1000).toLocaleString('vi-VN', VN_TIME)}`;
  const text = stateText(v);
  if (card.state.textContent !== text) card.state.textContent = text;
  card.state.classList.toggle('error', v.state === 'error');
  const working = v.state === 'reading' || v.state === 'rendering';
  card.frame.style.setProperty('--done', working ? v.done / v.total : 0);
  card.waiting.textContent = working ? `${v.done}/${v.total}` : '';
  if (v.rendered && !card.img) {
    card.img = new Image();
    card.img.alt = '';
    card.img.src = `api/videos/${v.id}/preview`;
    card.frame.replaceChildren(card.img);
    card.frame.classList.add('ready');
  }
  card.frame.disabled = v.state !== 'done';
  card.frame.setAttribute('aria-label', v.state === 'done' ? `Xem video: ${v.title}` : text);
  card.download.hidden = v.state !== 'done';
  card.retry.hidden = v.state !== 'error';
  card.remove.hidden = v.state === 'deleting';
  for (const b of card.actions.children) b.setAttribute('aria-label', `${b.textContent}: ${v.title}`);
}

function showVideos(videos) {
  const box = $('videos');
  const wanted = new Set(videos.map((v) => v.id));
  for (const [id, card] of cards) if (!wanted.has(id)) { card.el.remove(); cards.delete(id); }
  videos.forEach((v, i) => {
    if (!cards.has(v.id)) cards.set(v.id, makeCard(v.id));
    const card = cards.get(v.id);
    fill(card, v);
    if (box.children[i] !== card.el) box.insertBefore(card.el, box.children[i] ?? null);
  });
}

const list = listing('videos', 12, showVideos);
loadVoices().catch(noVoices);
showFiles();
list.refresh();

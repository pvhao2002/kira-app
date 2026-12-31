'use strict';

const MAX_PROMPT = 2000;

// ---- new pictures -----------------------------------------------------------------------------------------------
let sending = false;

function measure() {
  const chars = [...form.prompt.value.normalize('NFC').trim()].length;
  $('count').textContent = `${count(chars)} / ${count(MAX_PROMPT)} ký tự. Mỗi máy vẽ một ảnh, một ảnh mất từ nửa tiếng tới vài tiếng.`;
  $('count').classList.toggle('error', chars > MAX_PROMPT);
  $('create').disabled = sending || chars === 0 || chars > MAX_PROMPT;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  sending = true;
  measure();
  say('Đang gửi…');
  try {
    const { ids } = await api('pictures', 'POST', { prompt: form.prompt.value, shape: form.shape.value, count: Number(form.count.value) });
    say(`Đã xếp ${ids.length} ảnh vào hàng đợi. Đóng trang này thì máy vẫn vẽ tiếp.`); // the words stay, to change them a little
    list.first();
  } catch (error) {
    say(error.message, true);
  } finally {
    sending = false;
    measure();
  }
});
form.prompt.addEventListener('input', measure);

// ---- pictures ---------------------------------------------------------------------------------------------------
const cards = new Map(); // id -> card; a card stays the same element, so keyboard focus survives a refresh

function timeLeft(seconds) {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} phút`;
  return `${Math.floor(minutes / 60)} tiếng${minutes % 60 ? ` ${minutes % 60} phút` : ''}`;
}

function stateText(p) {
  switch (p.state) {
    case 'waiting': return 'Đang chờ';
    case 'painting':
      if (p.step === 0) return `${p.painter} vừa bắt đầu vẽ`;
      if (p.step === p.steps) return `${p.painter} đang hoàn thiện`;
      return `${p.painter} đang vẽ, bước ${p.step}/${p.steps}, còn khoảng ${timeLeft(Math.max(60, p.left))}`;
    case 'pushing': return p.error ? `Đang đẩy lên. ${p.error} Máy sẽ tự thử lại.` : 'Đang đẩy lên';
    case 'done': return 'Xong';
    case 'deleting': return p.error ? `Đang xoá. ${p.error} Máy sẽ tự thử lại.` : 'Đang xoá';
    default: return `Lỗi: ${p.error}`;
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
  card.frame.addEventListener('click', async () => {
    tell('');
    const tab = window.open('about:blank'); // now, because after waiting for the address the browser would block it
    try {
      const { url } = await api(`pictures/${id}/image`);
      if (tab) { tab.opener = null; tab.location.replace(url); } else location.assign(url);
    } catch (e) { tab?.close(); tell(e.message); }
  });
  card.download = button('Tải', tell, async () => { location.assign((await api(`pictures/${id}/image?download=1`)).url); });
  card.again = button('Vẽ lại', tell, async () => { await api(`pictures/${id}/again`, 'POST'); await list.first(); });
  card.retry = button('Thử lại', tell, async () => { await api(`pictures/${id}/retry`, 'POST'); await list.refresh(); });
  card.remove = button('Xoá', tell, async () => {
    if (!confirm('Xoá ảnh này, cả trên Hugging Face?')) return;
    await api(`pictures/${id}`, 'DELETE');
    await list.refresh();
  });
  card.actions.append(card.download, card.again, card.retry, card.remove);
  return card;
}

function fill(card, p) {
  card.words.textContent = p.prompt;
  card.words.title = p.prompt;
  card.about.textContent = new Date(p.created_at * 1000).toLocaleString('vi-VN', VN_TIME);
  const text = stateText(p);
  if (card.state.textContent !== text) card.state.textContent = text;
  card.state.classList.toggle('error', p.state === 'error');
  card.frame.style.setProperty('--done', p.state === 'painting' ? p.step / p.steps : 0);
  card.waiting.textContent = p.state === 'painting' && p.step ? `${p.step}/${p.steps}` : '';
  if (p.painted && !card.img) {
    card.img = new Image();
    card.img.alt = p.prompt;
    card.img.src = `api/pictures/${p.id}/preview`;
    card.frame.replaceChildren(card.img);
    card.frame.classList.add('ready');
  }
  card.frame.disabled = p.state !== 'done';
  card.frame.setAttribute('aria-label', p.state === 'done' ? `Xem ảnh lớn: ${p.prompt}` : text);
  card.download.hidden = p.state !== 'done';
  card.again.hidden = !p.painted || p.state === 'deleting';
  card.retry.hidden = p.state !== 'error';
  card.remove.hidden = p.state === 'deleting';
  for (const b of card.actions.children) b.setAttribute('aria-label', `${b.textContent}: ${p.prompt}`);
}

function showPictures(pictures) {
  const box = $('pictures');
  const wanted = new Set(pictures.map((p) => p.id));
  for (const [id, card] of cards) if (!wanted.has(id)) { card.el.remove(); cards.delete(id); }
  pictures.forEach((p, i) => {
    if (!cards.has(p.id)) cards.set(p.id, makeCard(p.id));
    const card = cards.get(p.id);
    fill(card, p);
    if (box.children[i] !== card.el) box.insertBefore(card.el, box.children[i] ?? null);
  });
}

const list = listing('pictures', 12, showPictures);
measure();
list.refresh();

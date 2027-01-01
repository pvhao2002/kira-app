'use strict';
// The owner's voices. The file is opened and cut here, so any kind the browser can play will do, and only 8 seconds leave it.

const CLIP_SECONDS = 8; // the reader listens to no more
const LEAST_SECONDS = 3;
const LONGEST_FILE = 200 * 2 ** 20; // it is unpacked in memory
const voiceForm = $('voice');

function tellVoice(text, failed = false) {
  $('voice-said').textContent = text;
  $('voice-said').className = failed ? 'error' : '';
}

/** Where somebody speaks. A click or a knock is too short to count, and of a pause only the edges stay. */
function speech(wave, rate) {
  const step = Math.round(rate / 50);
  const loud = [];
  for (let at = 0; at + step <= wave.length; at += step) {
    let sum = 0;
    for (let i = at; i < at + step; i += 1) sum += wave[i] * wave[i];
    loud.push(Math.sqrt(sum / step));
  }
  const level = loud.toSorted((a, b) => a - b)[Math.floor(loud.length * 0.95)] * 0.15;
  const kept = loud.flatMap((_, n) => (loud.slice(Math.max(0, n - 10), n + 11).filter((v) => v > level).length > 5 ? [n * step] : []));
  const out = new Float32Array(Math.min(kept.length * step, CLIP_SECONDS * rate));
  kept.slice(0, Math.floor(out.length / step)).forEach((at, n) => out.set(wave.subarray(at, at + step), n * step));
  return out;
}

/** The first seconds in which somebody speaks, as one channel. */
async function cut(file) {
  if (file.size > LONGEST_FILE) throw new Error('File quá lớn. Cắt ngắn lại, chỉ cần vài giây có tiếng nói.');
  const context = new OfflineAudioContext(1, 1, 44100); // decodes to this rate; makes no sound
  let sound;
  try {
    sound = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('Trình duyệt không mở được file này. Thử file mp3, m4a hoặc wav.');
  }
  const wave = new Float32Array(sound.length);
  for (let c = 0; c < sound.numberOfChannels; c += 1) {
    const channel = sound.getChannelData(c);
    for (let i = 0; i < wave.length; i += 1) wave[i] += channel[i] / sound.numberOfChannels;
  }
  const loudest = wave.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  if (loudest < 0.01) throw new Error('File này không có tiếng.');
  const clip = speech(wave, sound.sampleRate);
  if (clip.length < LEAST_SECONDS * sound.sampleRate) throw new Error(`Cần ít nhất ${LEAST_SECONDS} giây có tiếng nói.`);
  return wav(clip, sound.sampleRate);
}

function wav(wave, rate) {
  const data = new DataView(new ArrayBuffer(44 + wave.length * 2));
  const word = (at, text) => [...text].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'); data.setUint32(4, 36 + wave.length * 2, true); word(8, 'WAVEfmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, rate, true); data.setUint32(28, rate * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true);
  word(36, 'data'); data.setUint32(40, wave.length * 2, true);
  wave.forEach((v, i) => data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Blob([data], { type: 'audio/wav' });
}

function showOwnVoices(own) {
  $('mine').hidden = own.length === 0;
  $('own-voices').replaceChildren(...own.map((v) => {
    const el = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = v.name;
    const remove = button('Xoá', (text) => tellVoice(text, true), async () => {
      if (!confirm(`Xoá giọng ${v.name}? Bài đã đọc xong vẫn còn.`)) return;
      await api(`voices/${v.id}`, 'DELETE');
      showOwnVoices(await loadVoices());
      tellVoice('Đã xoá.');
    });
    remove.setAttribute('aria-label', `Xoá giọng ${v.name}`);
    el.append(name, remove);
    return el;
  }));
}

$('own').addEventListener('click', () => { tellVoice(''); $('voices').showModal(); });
$('close').addEventListener('click', () => $('voices').close());
voiceForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('add').disabled = true;
  tellVoice('Đang cắt và gửi…');
  try {
    const clip = await cut(voiceForm.file.files[0]);
    const name = voiceForm.elements.name.value;
    const { id } = await api('voices', 'POST', clip, { 'Content-Type': 'audio/wav', 'X-Name': encodeURIComponent(name) });
    showOwnVoices(await loadVoices(OWN + id));
    keepVoice();
    voiceForm.reset();
    $('voices').close();
    say(`Đã thêm giọng ${name.trim()} và chọn sẵn cho bài tới.`);
  } catch (error) {
    tellVoice(error.message, true);
  } finally {
    $('add').disabled = false;
  }
});

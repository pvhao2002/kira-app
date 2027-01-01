'use strict';
// The list of voices in the form, and the button to hear one.

const sample = new Audio();
const showSample = () => { $('sample').textContent = sample.paused ? 'Nghe thử giọng' : 'Dừng nghe thử'; };
['play', 'pause', 'ended'].forEach((name) => sample.addEventListener(name, showSample));

$('sample').addEventListener('click', () => {
  if (!sample.paused) { sample.pause(); return; }
  document.querySelectorAll('audio, video').forEach((playing) => playing.pause());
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

const noVoices = () => say('Không tải được danh sách giọng. Tải lại trang.', true);

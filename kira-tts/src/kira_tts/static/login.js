'use strict';

const BARS = 48;
const $ = (id) => document.getElementById(id);
const wave = $('wave');
const password = $('password');

// Three words of different length, so it looks spoken and not like a graph.
const WORDS = [[0, 13], [16, 21], [40, 8]];
const tall = (i) => {
  const [start, length] = WORDS.find(([from, n]) => i >= from && i < from + n) ?? [i, 1];
  const inside = Math.sin(Math.PI * (i - start + .5) / length);
  return length === 1 ? .04 : .12 + .88 * inside * (.55 + .45 * Math.abs(Math.sin(i * 1.9)));
};
const bars = Array.from({ length: BARS }, (_, i) => {
  const bar = document.createElement('i');
  bar.style.setProperty('--at', i);
  bar.style.setProperty('--tall', tall(i).toFixed(3));
  return bar;
});
wave.append(...bars);

let settle;
function jump() {
  // Random heights: the wave must not tell anyone watching what or how much was typed.
  for (const bar of bars) bar.style.setProperty('--tall', (.1 + Math.random() * .9).toFixed(3));
  clearTimeout(settle);
  settle = setTimeout(() => bars.forEach((bar, i) => bar.style.setProperty('--tall', tall(i).toFixed(3))), 220);
}

function say(text) {
  $('said').textContent = text;
  password.setAttribute('aria-invalid', String(text !== ''));
  wave.classList.toggle('wrong', text !== '');
}

password.addEventListener('input', () => { say(''); jump(); });

$('show').addEventListener('click', () => {
  const show = password.type === 'password';
  password.type = show ? 'text' : 'password';
  $('show').textContent = show ? 'Ẩn' : 'Hiện';
  $('show').setAttribute('aria-pressed', String(show));
  password.focus();
});

$('login').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('enter').disabled) return;
  $('enter').disabled = true;
  say('');
  wave.classList.add('checking');
  try {
    const res = await fetch('api/login', {
      method: 'POST', headers: { 'X-Kira-Tts': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: password.value }),
    }).catch(() => { throw new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'); });
    if (res.ok) {
      location.replace(sessionStorage.getItem('back') === '/pictures.html' ? '/pictures.html' : '/');
      sessionStorage.removeItem('back');
      return;
    }
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message ?? `Máy chủ trả lỗi ${res.status}. Thử lại sau ít phút.`);
  } catch (error) {
    wave.classList.remove('checking');
    $('enter').disabled = false;
    say(error.message);
    password.select();
  }
});

// Back from the page after signing in: the browser may show this page as it was left, still checking.
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

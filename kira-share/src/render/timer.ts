import { h } from '../dom';
import { formatClock, splitDurations, type Duration } from '../timers';

const running = new Set<() => void>();

/** One shared context, created/resumed inside a click: iOS only lets audio start from a user gesture. */
let audio: AudioContext | undefined;

function unlockAudio(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = undefined;
  }
}

/** Cancels every running cooking timer; called on each route change. */
export function stopTimers(): void {
  for (const stop of [...running]) stop();
}

function announce(text: string): void {
  document.getElementById('sr-status')?.replaceChildren(text);
}

/** A short two-tone chime, made with Web Audio so no sound file is needed. */
function chime(): void {
  const ctx = audio;
  if (ctx) {
    [880, 660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.2, ctx.currentTime + i * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.35 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.35);
      osc.stop(ctx.currentTime + i * 0.35 + 0.3);
    });
  }
  // No audio: the visual and screen-reader cues still fire.
  navigator.vibrate?.([200, 100, 200]);
}

/** A button that counts down `duration`; click again to cancel. */
export function timerButton(duration: Duration, now: () => number = Date.now): HTMLButtonElement {
  const idle = `⏱ ${duration.label}`;
  // The visible text ticks every second; the accessible name changes only on start/stop.
  const button = h('button', { class: 'timer', type: 'button', 'aria-label': `Hẹn giờ ${duration.label}` }, idle);
  let stop: (() => void) | undefined;

  const reset = (text = idle) => {
    stop = undefined;
    button.textContent = text;
    button.setAttribute('aria-label', `Hẹn giờ ${duration.label}`);
    button.classList.remove('running');
  };

  button.addEventListener('click', () => {
    if (stop) {
      stop();
      announce(`Đã huỷ hẹn giờ ${duration.label}.`);
      return;
    }
    unlockAudio();
    // Count down to a fixed deadline: background tabs throttle timers, the deadline stays right.
    const deadline = now() + duration.seconds * 1000;
    const tick = () => {
      const left = (deadline - now()) / 1000;
      if (left > 0) {
        button.textContent = `⏱ ${formatClock(left)} — bấm để huỷ`;
        return;
      }
      cleanup();
      reset(`✓ Xong ${duration.label}!`);
      button.classList.add('done');
      announce(`Hết giờ: ${duration.label}.`);
      chime();
    };
    const interval = setInterval(tick, 1000);
    const cleanup = () => {
      clearInterval(interval);
      running.delete(cancel);
    };
    const cancel = () => {
      cleanup();
      reset();
    };
    stop = cancel;
    running.add(cancel);
    button.classList.remove('done');
    button.classList.add('running');
    button.setAttribute('aria-label', `Huỷ hẹn giờ ${duration.label} đang chạy`);
    announce(`Bắt đầu hẹn giờ ${duration.label}.`);
    tick();
  });
  return button;
}

/** A recipe step's text with its durations turned into timer buttons. */
export function stepWithTimers(text: string): (string | HTMLButtonElement)[] {
  return splitDurations(text).map((part) => (typeof part === 'string' ? part : timerButton(part)));
}

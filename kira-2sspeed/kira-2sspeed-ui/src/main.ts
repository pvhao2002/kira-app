import './fonts.css';
import './styles.css';
import { Game, type Entrant, type RaceSetup } from './game';
import { Keys } from './input';
import { Online, type ResultRow, type RoomView, type Status } from './net/online';
import { CARS, ITEMS, KINDS, type Look } from './shop/catalog';
import { award, loadProfile, reward, saveProfile, STORE_KEY } from './shop/profile';
import { MAPS } from './sim/maps';
import { rng } from './sim/math';
import { Sound } from './sound';
import type { App, Screen } from './ui/app';
import { h } from './ui/dom';
import { codeFrom, onlinePage, REASONS, roomPage } from './ui/lobby';
import { homePage, mapPage, namePage } from './ui/menu';
import { resultPage } from './ui/result';
import { openHelp, openPause, openSettings } from './ui/settings';
import { touchControls } from './ui/touch';
import { Garage } from './view/garage';
import { Governor, startStep } from './view/quality';
import { Stage } from './view/stage';
import { FONT } from './view/world';

const BOT_NAMES = ['Tí', 'Tèo', 'Sửu', 'Bờm', 'Cuội', 'Mận', 'Bưởi', 'Ổi', 'Xoài', 'Nhãn', 'Mít', 'Na', 'Khế', 'Dừa'];

const ui = document.getElementById('ui')!;
const canvas = document.getElementById('view') as HTMLCanvasElement;
const toastBox = document.getElementById('toast')!;

function start(): void {
  let store: Storage | null = null;
  try {
    store = window.localStorage;
  } catch {
    // Storage is blocked: the game keeps everything in memory.
  }
  const profile = loadProfile(store);
  const phone = matchMedia('(pointer: coarse)').matches;
  let touch = matchMedia('(hover: none) and (pointer: coarse)').matches;

  const govern = (): Governor => {
    const { quality } = profile.settings;
    return new Governor(startStep(quality, phone, innerWidth * innerHeight * devicePixelRatio ** 2), quality !== 'auto');
  };
  let governor = govern();
  const stage = new Stage(canvas, governor.step);
  const garage = new Garage(stage);
  const sound = new Sound();
  sound.volume = profile.settings.sound;
  const keys = new Keys();
  keys.attach(window);
  const online = new Online(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);

  let screen: Screen | null = null;
  let game: Game | null = null;
  /** False while a map is being built. */
  let playing = false;
  /** Counts race starts, so a start that was overtaken by another one stops. */
  let starts = 0;
  let seat: App['seat'] = null;
  let room: RoomView | null = null;
  let line: Status = 'closed';
  let paused = false;

  // --- pages ------------------------------------------------------------------------------------------------------------

  const place = (jump = false): void => {
    // Pages without a place for the car look at the wall further down the street.
    garage.stand(screen?.stand?.getBoundingClientRect() ?? { left: innerWidth * 0.85, top: innerHeight * 0.3, width: innerWidth, height: innerHeight * 0.6 }, jump);
  };

  const show = (next: Screen): void => {
    const first = screen === null && game === null;
    dropGame();
    screen?.leave?.();
    screen = next;
    ui.replaceChildren(next.el);
    keys.mode = next.mode ?? 'menu';
    keys.online = false;
    place(first);
    next.focus?.focus({ preventScroll: true });
  };

  const home = (): void => {
    leaveSeat();
    online.close();
    show(homePage(app));
  };

  const leaveSeat = (): void => {
    if (!seat) return;
    seat = room = null;
    online.leave();
    forgetLink();
  };

  /** The address names a room only while this player sits in it. */
  const forgetLink = (): void => history.replaceState(null, '', location.pathname + location.search);

  /** Takes open dialogs away without running what they do on closing. */
  const clearSigns = (): void => {
    paused = false;
    document.querySelectorAll('dialog').forEach((d) => d.remove());
  };

  let toastTimer = 0;
  const toast = (text: string): void => {
    toastBox.textContent = text;
    toastBox.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastBox.hidden = true), 3500);
  };

  const app: App = {
    profile, online, garage, sound,
    get seat() {
      return seat;
    },
    get room() {
      return room;
    },
    save() {
      if (!saveProfile(store, profile)) toast('Trình duyệt không cho lưu, tắt trang là mất xu và xe.');
    },
    show, toast, home,
    solo: (map, laps, skill) => race({ map, laps, skill, entrants: field(map) }),
    dial() {
      if (line === 'closed') online.connect(profile.name, profile.look);
    },
    leaveRoom() {
      leaveSeat();
      show(onlinePage(app));
    },
    settings: () => settings(),
    help: () => openHelp(touch),
  };

  const settings = (closed: () => void = () => {}): void => {
    let help = false;
    const { quality } = profile.settings;
    openSettings(profile, {
      changed() {
        sound.volume = profile.settings.sound;
        fpsBox.hidden = !profile.settings.fps;
        app.save();
      },
      help() {
        help = true;
        document.querySelector('dialog')?.close();
      },
      closed() {
        if (profile.settings.quality !== quality) {
          governor = govern();
          stage.setStep(governor.step, game?.scene);
          game?.watch(governor);
        }
        if (help) openHelp(touch, closed);
        else closed();
      },
    });
  };

  // --- races ------------------------------------------------------------------------------------------------------------

  /** Seven computer drivers and the player, who starts near the back. */
  const field = (map: number): Entrant[] => {
    const random = rng(Date.now() ^ (map * 7919));
    const names = [...BOT_NAMES].sort(() => random() - 0.5);
    const any = (n: number): number => Math.floor(random() * n);
    const bots = names.slice(0, 7).map((name, i): Entrant => ({
      slot: i + 1, name, kind: 'bot',
      look: KINDS.map((k) => (k === 'car' ? any(CARS.length) : random() < 0.6 ? any(ITEMS[k].length) : 0)) as Look,
    }));
    bots.splice(5, 0, { slot: 0, name: profile.name, look: profile.look, kind: 'own' });
    return bots;
  };

  const dropGame = (): void => {
    starts++;
    if (!game) return;
    playing = false;
    game.dispose();
    game = null;
    garage.enter();
  };

  const race = (setup: RaceSetup): void => {
    void build(setup).catch((e: unknown) => {
      console.error(e);
      home();
      toast('Không dựng được đường đua này. Thử lại xem.');
    });
  };

  const build = async (setup: RaceSetup): Promise<void> => {
    clearSigns();
    dropGame();
    const mine = starts;
    screen?.leave?.();
    screen = null;
    keys.mode = 'menu';
    ui.replaceChildren(h('main', { class: 'page loading' }, h('p', { class: 'sign', role: 'status' }, 'Đang ra ', h('b', {}, MAPS[setup.map].name))));
    // Let the sign appear before the machine is busy.
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    if (mine !== starts) return;
    garage.leave();
    const next = new Game(stage, keys, sound, setup, { over: (rows) => over(setup, rows), pause: () => pause(setup) }, governor);
    game = next;
    next.thumbs = touch;
    await next.warmUp();
    if (mine !== starts) return;
    ui.replaceChildren(next.hud.el, ...(touch ? [touchControls(keys)] : []));
    keys.mode = 'race';
    keys.online = setup.net !== undefined;
    playing = true;
    setup.net?.online.loaded(setup.net.race);
  };

  const pause = (setup: RaceSetup): void => {
    if (paused || !game) return;
    paused = true;
    game.pause = true;
    keys.mode = 'menu';
    const resume = (): void => {
      paused = false;
      if (!game) return;
      game.pause = false;
      keys.mode = 'race';
      keys.online = setup.net !== undefined;
    };
    openPause({
      online: setup.net !== undefined,
      resume,
      restart: () => {
        paused = false;
        race(setup);
      },
      settings: () => settings(resume),
      quit: () => {
        paused = false;
        if (setup.net) app.leaveRoom();
        else show(mapPage(app));
      },
    });
  };

  /** Escape, and a solo race in a tab nobody looks at. */
  const halt = (): void => {
    if (game && playing) document.querySelector<HTMLButtonElement>('.hud .pause')?.click();
  };

  /** Away for too long: the race went on, or ended, without this player. */
  const missed = (): void => {
    clearSigns();
    show(roomPage(app));
    toast('Mất mạng hơi lâu nên trận vừa rồi không tính cho bạn.');
  };

  const over = (setup: RaceSetup, rows: ResultRow[]): void => {
    const slot = setup.entrants.find((e) => e.kind === 'own')!.slot;
    const at = rows.findIndex((r) => r.slot === slot);
    if (at < 0) return missed();
    const { ms } = rows[at];
    const def = MAPS[setup.map];
    const coins = reward({ level: def.level, rank: at + 1, distance: setup.laps / def.laps, online: setup.net !== undefined, finished: ms !== null });
    const { record } = award(profile, def.id, coins, setup.laps === def.laps ? ms : null);
    app.save();
    clearSigns();
    const toRoom = (): void => show(roomPage(app));
    show(resultPage({
      map: setup.map, rows, slot, coins, purse: profile.coins, record,
      again: setup.net ? { label: 'Về phòng', go: toRoom } : { label: 'Đua lại', go: () => race({ ...setup, entrants: field(setup.map) }) },
      out: setup.net ? { label: 'Rời phòng', go: () => app.leaveRoom() } : { label: 'Đổi đường', go: () => show(mapPage(app)) },
      ready: setup.net && (() => {
        toRoom();
        online.ready(true);
      }),
    }));
    sound.play('coin');
  };

  // --- the line to the service ------------------------------------------------------------------------------------------

  online.on('status', (s) => {
    const lost = line === 'retrying';
    line = s;
    if (!game?.online) return;
    if (s === 'retrying') game.hud.say('Mất mạng, đang nối lại…', 60_000);
    else if (s === 'open' && lost) game.hud.say('Đã nối lại');
  });
  online.on('joined', (e) => {
    const again = seat?.room === e.room && seat.slot === e.slot;
    seat = { room: e.room, slot: e.slot };
    history.replaceState(null, '', `#/phong/${e.room}`);
    if (!again) show(roomPage(app));
  });
  online.on('room', (r) => {
    room = r;
    const mine = r.seats.find((s) => s.slot === seat?.slot);
    // The result comes right before the room is free again; without one this player was not in the race any more.
    if (game?.online && playing && mine && !mine.racing) missed();
  });
  online.on('load', (e) => {
    if (!seat || !room) return;
    const own = seat.slot;
    const { seats } = room;
    const entrants = e.grid.flatMap((slot): Entrant[] => {
      const s = seats.find((v) => v.slot === slot);
      return s ? [{ slot, name: s.name, look: s.look, kind: slot === own ? 'own' : 'remote' }] : [];
    });
    if (entrants.some((v) => v.kind === 'own')) race({ map: e.map, laps: e.laps, skill: 0, entrants, net: { online, race: e.race } });
  });
  online.on('left', ({ reason }) => {
    if (!seat) return;
    seat = room = null;
    clearSigns();
    forgetLink();
    show(onlinePage(app, REASONS[reason] ?? ''));
  });

  const joinFromLink = (): boolean => {
    const code = location.hash.startsWith('#/phong/') ? codeFrom(location.hash) : null;
    if (!code || seat?.room === code) return false;
    leaveSeat();
    forgetLink();
    show(onlinePage(app));
    online.join(code);
    return true;
  };

  // --- window -----------------------------------------------------------------------------------------------------------

  keys.onCommand = (command) => {
    if (document.querySelector('dialog')) return;
    if (command === 'pause') halt();
    else if (command === 'ready') screen?.ready?.();
    else screen?.back?.();
  };

  addEventListener('keydown', (e) => {
    sound.unlock();
    if (game || document.querySelector('dialog')) return;
    if (e.key === 'Escape') return screen?.back?.();
    if (e.ctrlKey || e.altKey || e.metaKey || (e.target instanceof HTMLInputElement && e.target.type === 'text')) return;
    screen?.key?.(e);
  });
  addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (e.pointerType !== 'touch' || touch) return;
    // A laptop with a touch screen: the thumbs appear with the first touch.
    touch = true;
    if (game && playing) {
      game.thumbs = true;
      ui.append(touchControls(keys));
    }
  });
  ui.addEventListener('click', (e) => {
    if ((e.target as Element).closest('button')) sound.play('click');
  });
  addEventListener('resize', () => {
    stage.resize();
    place();
  });
  addEventListener('hashchange', () => void joinFromLink());
  addEventListener('online', () => online.wake());
  addEventListener('storage', (e) => {
    // Another tab has raced or shopped.
    if (e.key === STORE_KEY) Object.assign(profile, loadProfile(store));
  });
  document.addEventListener('visibilitychange', () => {
    sound.sleep(document.hidden);
    if (!document.hidden) online.wake();
    else if (!game?.online) halt();
  });
  document.addEventListener('contextmenu', (e) => {
    if (game) e.preventDefault();
  });

  // Turn the car by hand while no page element is in the way.
  let dragged: number | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    dragged = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragged === null || game) return;
    garage.drag(e.clientX - dragged);
    dragged = e.clientX;
  });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, () => (dragged = null));

  canvas.addEventListener('webglcontextlost', () => {
    toast('Trình duyệt vừa ngắt đồ họa, đang tải lại…');
    setTimeout(() => location.reload(), 1500);
  });

  const fpsBox = h('p', { class: 'fps', hidden: !profile.settings.fps });
  document.body.append(fpsBox);
  let before = 0;
  let counted = 0;
  let since = 0;
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const ms = now - before;
    before = now;
    if (game) {
      if (playing) game.frame(now, ms);
    } else {
      garage.frame(Math.min(0.1, Math.max(0, ms) / 1000));
      stage.renderer.render(garage.scene, stage.camera);
    }
    counted++;
    if (now - since < 500) return;
    if (!fpsBox.hidden) fpsBox.textContent = `${Math.round((counted * 1000) / (now - since))} FPS`;
    counted = 0;
    since = now;
  };

  garage.show(profile.look);
  const enter = (): void => {
    if (!joinFromLink()) home();
  };
  if (profile.name) enter();
  else show(namePage(app, enter));
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) {
    // For tests in a real browser; the production build drops it.
    Object.assign(window, { kira: { app, stage, garage, keys, online, sound, race, get game() { return game; }, get playing() { return playing; } } });
  }
}

function sorry(title: string, text: string): void {
  ui.replaceChildren(h('main', { class: 'page loading' }, h('div', { class: 'sign' }, h('h1', {}, title), h('p', {}, text))));
}

/** Signs in the 3D world are painted once, so their font has to be there first. */
const fonts = Promise.race([document.fonts.load(`700 40px ${FONT}`, 'PHỞ đ'), new Promise((done) => setTimeout(done, 2500))]).catch(() => {});

void fonts.then(() => {
  try {
    start();
  } catch (e) {
    console.error(e);
    sorry('Máy này chưa vẽ được 3D', 'Trò chơi cần WebGL 2. Thử bật tăng tốc phần cứng trong cài đặt trình duyệt, hoặc mở bằng Chrome, Edge, Firefox bản mới.');
  }
});

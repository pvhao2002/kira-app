import './fonts.css';
import './styles.css';
import { Afoot } from './afoot';
import { fetchAhead, loadClose, loadNear, loadPassers, loadPerson, loadRegulars, loadStreet, loadTraffic, loadVehicle, loadWalk, stopAhead, WHO, type VehicleArt, type Who } from './art/load';
import type { Clip } from './clip/highlights';
import { Game, type Entrant, type RaceSetup } from './game';
import { Ride, type Arrival, type Bill, type Order } from './ride';
import type { Road } from './road';
import { Calm } from './emotes';
import { Keys } from './input';
import { Pad } from './pad';
import { count, getRun, postRun, postTop, runId, usable, type Run } from './net/api';
import { Online, type ResultRow, type RoomView, type Status } from './net/online';
import { CARS, KINDS, type Look, type ModelId } from './shop/catalog';
import { dayOf, noteDay, playDaily, streetOf } from './shop/daily';
import { honour, stamp } from './shop/deeds';
import { solve } from './shop/stars';
import { PLACES } from './sim/places';
import { TRIALS } from './sim/trials';
import { Film, filmName } from './clip/film';
import { clipFormat, endingOf } from './clip/reel';
import { award, forPoints, loadProfile, reward, saveProfile, skillOf, STORE_KEY, tops } from './shop/profile';
import { bestRun, keepRun } from './shop/runs';
import { drawMap, drawShort, Party, RANDOM, type PartyView } from './party';
import { display, freeScreen, takeScreen } from './screen';
import type { By } from './sim/gates';
import { lapsOn, MAPS, trackOf } from './sim/maps';
import { PROMENADES } from './sim/passers';
import { nextForm } from './sim/form';
import { Cup, prize, type Standing } from './sim/cup';
import { TEAM_COINS, TEAMS, teamScore } from './sim/teams';
import { MEDALS } from './sim/medals';
import { counts, modeOf, type Mode, type Board } from './sim/modes';
import { LUCK } from './play/tet';
import { tetOn } from './sim/season';
import { Sound } from './sound';
import type { App, Screen } from './ui/app';
import { inked, openBrag } from './ui/brag';
import { cameraPage } from './ui/camera';
import { clipPage } from './ui/clip';
import { challengePage, openSend, runLink, verdict, waitPage } from './ui/challenge';
import type { Steering } from './ui/coach';
import { h, raceTime, count as digits } from './ui/dom';
import { driverPage } from './ui/drivers';
import { homePage, namePage } from './ui/menu';
import { podiumPage } from './ui/podium';
import { cupOf, pours, type Rules } from './ui/rules';
import { CITIES, nextGoal } from './ui/parts';
import { resultPage } from './ui/result';
import { codeFrom, REASONS, roomLink, roomPage } from './ui/room';
import { roam } from './ui/roam';
import { openHelp, openPause, openSettings } from './ui/settings';
import { bookPage, paidPage } from './ui/ride';
import { RideLine } from './net/rides';
import { topPage } from './ui/top';
import { trialPage, trialsPage } from './ui/trials';
import { emoteButton } from './ui/emotes';
import { seat as seatHands } from './ui/hands';
import { Talk, WHY } from './ui/talk';
import { Voice } from './net/voice';
import { touchControls, walkControls } from './ui/touch';
import { tipFor } from './ui/tips';
import { openPlaces } from './ui/walk';
import { Garage } from './view/garage';
import { Governor, startStep } from './view/quality';
import { VIEWS } from './view/chase';
import { Stage } from './view/stage';
import { FONT } from './view/textures';
import { carOf, riderOf } from './view/vehicle';
import { holdZoom } from './zoom';

/** The dance goes on at least this long, however fast the street arrives. */
const DANCE_MS = 5000;
/** What is said on the way through a gate. */
const GOING: Record<By, string> = { walk: 'Đang sang', coach: 'Đang ngồi xe khách đi', plane: 'Đang bay tới' };

const page = document.getElementById('screen')!;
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
  display.mount(page, touch);

  const govern = (): Governor => {
    const { quality } = profile.settings;
    return new Governor(startStep(quality, phone, display.width * display.height * devicePixelRatio ** 2), quality !== 'auto');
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
  let game: Road | null = null;
  /** False while a map is being built. */
  let playing = false;
  /** Counts race starts, so a start that was overtaken by another one stops. */
  let starts = 0;
  /** The computer drivers this player waits with; null outside of a room. */
  let party: Party | null = null;
  /** The seat this player has in a room of the service, and that room as last heard of. */
  let seat: { room: string; slot: number } | null = null;
  let room: RoomView | null = null;
  /** The street and laps of a room nobody else can enter yet. */
  let choice: Rules & { map: number; laps: number } = { map: RANDOM, laps: 2, mode: 'race', rain: false, cup: 1 };
  /** The cup against computer drivers that is on. Among friends the service keeps the points, and tells them with every result. */
  let cup: Cup | null = null;
  let told: Standing | null = null;
  /** What chance has in store for the next race alone, so that its street can be fetched early. */
  let drawn = drawMap(Math.random, null);
  /** The same for a race that starts at once. */
  let swift = drawShort(Math.random, null);
  /** The next room this player gets is their own and its link is wanted. */
  let inviting = false;
  let line: Status = 'closed';
  let paused = false;
  const calm = new Calm();

  // --- voices -----------------------------------------------------------------------------------------------------------

  const voice = new Voice({ voice: (on) => online.voice(on), signal: (to, kind, sdp) => online.signal(to, kind, sdp) });
  const talk = new Talk(voice, (slot) => room?.seats.find((s) => s.slot === slot)?.name, 0, (on) => (sound.quiet = on));
  voice.onProblem = (why) => toast(WHY[why]);
  voice.onChange = () => {
    talk.draw();
    offerTalk();
  };
  /** Friends in a room have the microphone in the lobby and on the road, and wherever they go while it is in use. */
  const offerTalk = (): void => {
    const among = Voice.possible && room !== null && !room.open;
    talk.el.hidden = !among || (voice.state === 'off' && !game?.online && !screen?.refresh);
    if (ui.contains(talk.el)) return;
    const title = ui.querySelector('.top h1');
    // Before the display of a race: the styles know the thumbs as what comes right after that.
    title ? title.after(talk.el) : ui.prepend(talk.el);
  };

  // --- pages ------------------------------------------------------------------------------------------------------------

  /** The window, the phone or the page has changed its shape. */
  const refit = (): void => {
    const { width, height, free } = display;
    display.fit();
    seatHands(profile.settings.hands);
    if (display.free && !free) freeScreen();
    else if (free && !display.free && document.fullscreenElement) void takeScreen();
    if (width !== display.width || height !== display.height) stage.resize();
  };

  /** A phone plays on its whole screen. Whoever leaves that on purpose is left alone until the next race. */
  let whole = touch;
  const widen = (): void => {
    if (whole && !display.free && !document.fullscreenElement && navigator.userActivation?.isActive !== false) void takeScreen();
  };

  const place = (jump = false): void => {
    // Pages without a place for the car look at the wall further down the street.
    const { width: w, height: h } = display;
    const free = screen?.stand ?? dancing;
    garage.stand(free ? display.box(free) : { left: w * 0.85, top: h * 0.3, width: w, height: h * 0.6 }, jump);
  };

  const show = (next: Screen): void => {
    const first = screen === null && game === null;
    dropGame();
    screen?.leave?.();
    screen = next;
    ui.replaceChildren(next.el);
    offerTalk();
    display.upright = next.upright === true;
    refit();
    widen();
    keys.mode = next.mode ?? 'menu';
    keys.online = false;
    if (next.street !== undefined) foresee(next.street);
    place(first);
    next.focus?.focus({ preventScroll: true });
  };

  /** Has the files of the next race fetched while the player looks around; null while its street is anybody's guess. */
  const foresee = (map: number | null): void => fetchAhead(map === null ? null : MAPS[map].id, stage.detail, riderOf(profile.look));
  /** The street of the room. In one with others the service draws it. */
  const foreseeRoom = (): void => {
    const { map, alone } = view();
    foresee(map !== RANDOM ? map : alone ? drawn : null);
  };

  const home = (): void => {
    leaveSeat();
    forgetLink();
    online.close();
    party = cup = null;
    // Whoever turns down a challenge may not have told a name yet.
    show(profile.name ? homePage(app) : namePage(app, home));
    if (profile.name) foresee(swift);
  };

  const meet = (notice?: string): void => {
    party ??= new Party(Math.random, performance.now());
    show(roomPage(app, notice));
    foreseeRoom();
  };

  const dial = (): void => {
    if (line === 'closed') online.connect(profile.name, profile.look);
  };

  const view = (): PartyView => {
    const v = (party ??= new Party(Math.random, performance.now())).view({ name: profile.name, look: profile.look }, room, seat?.slot ?? null, performance.now(), (slot) => cup?.points(slot) ?? 0);
    return v.alone ? { ...v, ...choice, leg: cup?.leg ?? 0 } : v;
  };

  /** The choice as friends would get it: what only one can play becomes a plain race. */
  const wanted = (): [number, number, Mode, boolean, number] => [choice.map, choice.laps, modeOf(choice.mode).room ? choice.mode : 'race', choice.rain, choice.cup];

  const share = (code: string): Promise<void> => hand(roomLink(code), `Vào phòng ${code} đua với tôi`, `Đã chép link phòng ${code}`);

  const hand = async (url: string, text: string, copied: string): Promise<void> => {
    // Phones have a proper share sheet; elsewhere the clipboard is quicker.
    if (matchMedia('(pointer: coarse)').matches && navigator.share) {
      try {
        await navigator.share({ title: 'Kira 2S Speed', text, url });
        return;
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return; // closed without sending
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast(copied);
    } catch {
      toast(url);
    }
  };

  const leaveSeat = (): void => {
    if (!seat) return;
    voice.off();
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

  /** Against seven computer drivers nobody has met yet, over the usual distance. */
  const solo = (map: number, day?: number): void => {
    const { members } = new Party(Math.random, performance.now()).view({ name: profile.name, look: profile.look }, null, null, performance.now());
    race({ map, laps: MAPS[map].laps, skill: null, mode: 'race', quick: true, day, entrants: members.map(({ slot, name, look, kind }) => ({ slot, name, look, kind: kind === 'own' ? 'own' : 'bot' })) });
  };

  /** One of the short trials, with somebody to pass where it asks for that. */
  const attempt = (n: number, again = false): void => {
    const { map, rivals = [] } = TRIALS[n];
    const { members } = new Party(Math.random, performance.now()).view({ name: profile.name, look: profile.look }, null, null, performance.now());
    const own = members.find((m) => m.kind === 'own')!;
    const others = members.filter((m) => m !== own).slice(0, rivals.length);
    race({ map, laps: trackOf(map).open ? 1 : 3, skill: null, mode: 'trial', trial: n, again, entrants: [
      { slot: own.slot, name: own.name, look: own.look, kind: 'own' },
      ...others.map(({ slot, name, look }, i): Entrant => ({ slot, name, look, kind: 'bot', skill: rivals[i] })),
    ] });
  };

  const app: App = {
    profile, online, garage, sound, talk,
    speaking: () => voice.speaking(),
    save() {
      if (!saveProfile(store, profile)) toast('Trình duyệt không cho lưu, tắt trang là mất xu và xe.');
    },
    show, toast, home,
    party: view,
    meet: () => meet(),
    invite() {
      if (seat) return void share(seat.room);
      inviting = true;
      dial();
      online.create(...wanted());
    },
    enter(code) {
      dial();
      if (code === null) online.quick();
      else online.join(code);
    },
    leaveRoom: home,
    choose(map, laps) {
      choice = { ...choice, map, laps };
      if (seat) online.choose(...wanted());
      else foreseeRoom();
    },
    emote(n) {
      if (!calm.may(performance.now())) return;
      online.emote(n);
      if (game) game.face(n);
      else screen?.emote?.(view().members[0].slot, n);
    },
    rules(rules) {
      if (rules.cup !== choice.cup) cup = null;
      choice = { ...choice, ...rules };
      if (seat) online.choose(...wanted());
    },
    start(skill) {
      const { alone, members, map, laps, mode, rain } = view();
      if (!alone) return online.start();
      const legs = cupOf(choice);
      if (legs > 1) cup ??= new Cup(legs);
      const entrants = members.filter(({ kind }) => kind === 'own' || modeOf(mode).rivals).map(({ slot, name, look, kind }): Entrant => ({ slot, name, look, kind: kind === 'own' ? 'own' : 'bot' })).map((e, i) => (mode === 'team' ? { ...e, team: i % 2 } : e));
      const chance = map === RANDOM;
      const on = chance ? drawn : map;
      race({ map: on, laps: mode === 'stroll' ? Infinity : lapsOn(MAPS[on], laps, chance), skill: skill ?? skillOf(profile), mode, rain: pours(mode, rain), entrants, cup: legs > 1 });
    },
    quick: () => solo(swift),
    today: (day = dayOf(Date.now())) => solo(streetOf(day), day),
    trial: (n, again) => attempt(n, again),
    duel: (id) => void duel(id),
    ride, walk,
    ahead: foresee,
    settings: () => settings(),
    help: () => help(),
  };

  const steering = (): Steering => (pad.used ? 'pad' : !touch ? 'keys' : profile.settings.wheel ? 'wheel' : 'arrows');
  const help = (closed?: () => void): void => openHelp(steering(), closed);

  const settings = (closed: () => void = () => {}): void => {
    let asked = false;
    const { quality } = profile.settings;
    openSettings(profile, {
      touch,
      changed() {
        sound.volume = profile.settings.sound;
        fpsBox.hidden = !profile.settings.fps;
        if (playing) thumbs();
        app.save();
      },
      help() {
        asked = true;
        document.querySelector('dialog')?.close();
      },
      closed() {
        if (profile.settings.quality !== quality) {
          governor = govern();
          stage.setStep(governor.step);
          game?.watch(governor);
        }
        if (asked) help(closed);
        else closed();
      },
    });
  };

  // --- races ------------------------------------------------------------------------------------------------------------

  const dropGame = (): void => {
    starts++;
    if (!game) return;
    playing = false;
    game.dispose();
    game = null;
    garage.enter();
  };

  /** What is needed to set up a race; its pictures and models are fetched on the way. */
  type Plan = Omit<RaceSetup, 'art' | 'tet' | 'skill'> & {
    /** Null for computer drivers as good as the player. */
    skill: number | null;
    /** One leg of the cup against computer drivers. */
    cup?: boolean;
    /** Begun on the front page, so that is the way out. */
    quick?: boolean;
    /** The street of this day, as in `dayOf`. */
    day?: number;
  };

  /** Out of a race and what belongs to it. */
  const leave = (plan: Plan): void => (plan.trial !== undefined ? show(trialsPage(app, plan.trial)) : plan.net || plan.rival || plan.quick ? home() : meet());

  const race = (setup: Plan): void => {
    void build(setup).catch((e: unknown) => lostWay(e, () => leave(setup)));
  };

  /** The street and everyone's vehicle. The player's own comes in full detail, and on a fast machine all of them. */
  const fetchArt = async (plan: Pick<Plan, 'map' | 'entrants'> & { mode?: Mode; trial?: number }, progress: (share: number) => void): Promise<RaceSetup['art']> => {
    const { detail } = stage;
    const all = plan.entrants.map((e) => e.look);
    const fine = detail === 2 ? all : plan.entrants.filter((e) => e.kind === 'own').map((e) => e.look);
    const get = async (list: Look[], level: 'hi' | 'lo'): Promise<Map<string, VehicleArt>> => {
      const seats = new Map<ModelId, Set<Who>>();
      for (const look of list) {
        const { model } = carOf(look);
        seats.set(model, (seats.get(model) ?? new Set()).add(riderOf(look)));
      }
      return new Map(await Promise.all([...seats].map(async ([m, whos]) => [m, await loadVehicle(m, level, [...whos])] as const)));
    };
    const [street, hi, lo, traffic] = await Promise.all([loadStreet(MAPS[plan.map].id, detail, progress), get(fine, 'hi'), get(all, 'lo'), plan.mode === 'rush' || (plan.trial !== undefined && TRIALS[plan.trial].task === 'rush') ? loadTraffic() : undefined]);
    return { street, garage: { hi, lo }, traffic };
  };

  /** Where the dancers are while a race is being set up. */
  let dancing: HTMLElement | null = null;
  /** Goes on the road without waiting for the end of the dance. */
  let skip: (() => void) | null = null;
  const hush = (): void => {
    dancing = skip = null;
    garage.dance(false);
    garage.gather(null);
    sound.dance(false);
  };

  /** The road from somewhere else. */
  const look = (): void => {
    if (!game || !playing) return;
    game.sight = profile.settings.view = (profile.settings.view + 1) % VIEWS.length;
    game.hud.say(`Góc nhìn: ${VIEWS[game.sight].name.toLowerCase()}`, 900);
    app.save();
  };

  /** What the thumbs press, over the race and right after its display. Whoever is taken along has nothing to steer. */
  const thumbs = (): void => {
    ui.querySelector('.touch')?.remove();
    if (!touch || game instanceof Film) return;
    const faces = emoteButton(app.emote, false);
    ui.append(game instanceof Afoot ? walkControls(keys, faces) : game instanceof Ride && game.setup.order ? h('div', { class: 'touch arrows' }, faces) : touchControls(keys, profile.settings.wheel, game instanceof Game && game.setup.mode === 'items', look, faces));
  };

  /** On to the street `map`, once it is loaded; until then `crew` dances. `make` puts everybody on the road, null when something else has begun. */
  const travel = async <A>(map: number, crew: Entrant[], fetch: (progress: (share: number) => void) => Promise<A>, make: (art: A) => Road, { film, again, tip, going = 'Đang ra' }: { film?: boolean; again?: boolean; tip?: string; going?: string } = {}): Promise<Road | null> => {
    clearSigns();
    dropGame();
    whole = touch;
    display.upright = film === true;
    refit();
    widen();
    const mine = starts;
    screen?.leave?.();
    screen = null;
    keys.mode = 'menu';
    drawn = drawMap(Math.random, map);
    swift = drawShort(Math.random, map);
    stopAhead();
    const bar = h('i');
    const hint = h('p', { class: 'city' }, CITIES[MAPS[map].city]);
    dancing = h('div', { class: 'stand' });
    // Everyone who is going to race dances until the street is there.
    const skipped = new Promise<void>((done) => (skip = done));
    ui.replaceChildren(h('main', { class: 'page loading', onpointerdown: () => skip?.() }, dancing,
      h('div', { class: 'sign', role: 'status' }, h('p', {}, film ? 'Đang dựng lại pha hay ở ' : `${going} `, h('b', {}, MAPS[map].name)), hint, h('div', { class: 'way' }, bar), tip ? h('p', { class: 'tip' }, tip) : null)));
    garage.gather([...crew].sort((a, b) => Number(b.kind === 'own') - Number(a.kind === 'own')).map((e) => ({ name: e.name, look: e.look, act: 'dance' })));
    garage.dance(true);
    sound.dance(true);
    place();
    const enough = new Promise((done) => setTimeout(done, film || again ? 0 : DANCE_MS));
    const art = await fetch((share) => (bar.style.transform = `scaleX(${share.toFixed(3)})`));
    if (mine !== starts) return null;
    hint.textContent = touch ? 'Chạm để vào luôn' : 'Nhấn Enter để vào luôn';
    await Promise.race([enough, skipped]);
    if (mine !== starts) return null;
    hint.textContent = film ? 'Máy quay chạy!' : 'Lên xe!';
    // Let the page show that before the machine is busy.
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    if (mine !== starts) return null;
    hush();
    garage.leave();
    const next = (game = make(art));
    next.thumbs = touch;
    next.sight = profile.settings.view;
    await next.warmUp();
    if (mine !== starts) return null;
    ui.replaceChildren(next.hud.el);
    offerTalk();
    thumbs();
    keys.mode = next.mode;
    keys.online = next.online;
    playing = true;
    return next;
  };

  /** Races begun; whoever comes back reads on where they were. */
  let tips = profile.races;

  const festive = (): boolean => {
    const { tet } = profile.settings;
    return tet === 'on' || (tet === 'auto' && tetOn(dayOf(Date.now())));
  };

  /** The own fastest run, where it is wanted and comparable. */
  const pastOf = (plan: Plan): Run | undefined => {
    if (!profile.settings.self || plan.net || plan.rival || plan.rain || !counts(plan.mode)) return undefined;
    const run = bestRun(store, plan.map, plan.laps);
    return run && usable(run) ? run : undefined;
  };

  const build = async (plan: Plan): Promise<void> => {
    const past = pastOf(plan);
    // Its vehicle may be one that nobody else drives today.
    const seen = past ? { ...plan, entrants: [...plan.entrants, { slot: -1, name: '', look: past.look, kind: 'ghost' as const }] } : plan;
    const there = await travel(plan.map, plan.entrants, (progress) => fetchArt(seen, progress), (art) => {
      const setup: RaceSetup = { ...plan, past, skill: plan.skill ?? profile.form, seed: plan.cup ? cup?.seed : undefined, art, tet: festive() && plan.trial === undefined, film: format !== null && plan.laps !== Infinity && plan.trial === undefined, coach: profile.races < 2 && plan.trial === undefined ? steering() : undefined };
      const next: Game = new Game(stage, keys, sound, setup, { over: (rows, run) => over(plan, next, rows, run), pause: () => pause({ stroll: plan.laps === Infinity, restart: plan.net || plan.laps === Infinity ? undefined : () => race({ ...plan, again: true }), quit: () => leave(plan) }), photograph: () => photograph(goOn), seen: (place) => noted(plan.map, place) }, governor);
      return next;
    }, { again: plan.again, tip: tipFor(steering(), tips++) });
    if (there) plan.net?.online.loaded(plan.net.race);
  };

  /** What films this browser can make. */
  const format = clipFormat();

  /** The best moment of a race once more, for others to watch. */
  const film = (plan: Plan, raced: Game, clip: Clip, result: string, back: () => void): void => {
    const { map, entrants, rain } = plan;
    const lost = (): void => {
      back();
      toast('Trình duyệt này không quay được clip.');
    };
    travel(map, entrants, async (progress) => (await Promise.all([fetchArt(plan, progress), inked(profile.name)]))[0], (art) => new Film(stage, sound, {
      map, entrants, rain, art, tet: raced.setup.tet, clip, format: format!, titles: { name: profile.name, street: MAPS[map].name, moment: clip.words, result }, crowd: raced.crowd,
    }, {
      done(blob) {
        clearSigns();
        count('clip');
        show(clipPage(new File([blob], filmName(map, endingOf(blob.type)), { type: blob.type }), back));
      },
      quit: (failed) => (failed ? lost() : back()),
    }, governor), { film: true }).catch((e: unknown) => lostWay(e, back));
  };

  // --- rides ------------------------------------------------------------------------------------------------------------

  /** New titles, told over whatever is on the screen. */
  const knight = (): void => {
    const { coins, names } = honour(profile);
    if (names.length) toast(`Danh hiệu mới: ${names.join(', ')}. Thưởng ${digits(coins)} xu`);
  };

  /** A stamp in the notebook. */
  const noted = (map: number, place: number): string | null => {
    const coins = stamp(profile, map, place);
    if (!coins) return null;
    knight();
    app.save();
    return `Đóng dấu ${PLACES[map][place].name}: +${coins} xu`;
  };

  /** What a driver has made since setting out, over all streets. */
  const shift = { rides: 0, earned: 0 };

  /** `come`: a driver comes from another street. */
  function ride(map: number, order?: Order, come?: Arrival): void {
    leaveSeat();
    if (!come) shift.rides = shift.earned = 0;
    const { name } = profile;
    const look = [...profile.look] as Look;
    // Any vehicle of that kind may come.
    const cars = order ? [...CARS.keys()].filter((i) => CARS[i].wheels === order.wheels) : [look[0]];
    const people = (who: Who) => loadPerson(who, stage.detail > 0 ? 0 : 1);
    const fetch = async (progress: (share: number) => void) => {
      // Anybody may sit on them.
      const looks = cars.flatMap((car) => WHO.map((_, who) => look.map((v, i) => (KINDS[i] === 'car' ? car : KINDS[i] === 'who' ? who : v)) as Look));
      const [art] = await Promise.all([fetchArt({ map, entrants: looks.map((l, slot) => ({ slot, name, look: l, kind: 'own' })) }, progress), order && people(riderOf(look))]);
      return { ...art, people };
    };
    const stop = (): void => {
      home();
      if (shift.rides) toast(`Chạy ${shift.rides} cuốc, được ${digits(shift.earned)} xu`);
    };
    travel(map, [{ slot: 0, name, look, kind: 'own' }], fetch, (art) => new Ride(stage, keys, sound, {
      map, me: { name, look }, order, take: profile.settings.take, jobs: profile.settings.jobs, come, tet: festive(), art,
      line: (hears) => new RideLine(online, dial, map, order?.wheels ?? CARS[look[0]].wheels, hears),
    }, {
      earned(coins, what) {
        shift.earned += coins;
        profile.stats.fares += coins;
        if (what !== 'tip') shift.rides++;
        if (what === 'meal') profile.stats.meals++;
        else if (what === 'ride') profile.stats.rides++;
        profile.coins += coins;
        knight();
        app.save();
      },
      arrived: (bill) => arrived(map, bill),
      cancelled: () => show(bookPage(app)),
      taking(all) {
        profile.settings.take = all;
        app.save();
      },
      pause: () => pause({ ride: true, quit: stop }),
      nearing: foresee,
      cross: (to, on) => ride(to, undefined, on),
    }, governor), come && { again: true, going: 'Đang chạy sang' }).then((there) => there && come && keys.resume()).catch((e: unknown) => lostWay(e, home));
  }

  // --- on foot ----------------------------------------------------------------------------------------------------------

  /** Told once a visit how to walk. */
  let walked = false;

  /** `by`: through a gate from another street, and how. */
  function walk(map: number, from: number, by?: By): void {
    leaveSeat();
    const { name } = profile;
    const look = [...profile.look] as Look;
    const { id } = MAPS[map];
    const { detail } = stage;
    const who = riderOf(look);
    const shrink = detail > 0 ? 0 : 1;
    const fetch = async (progress: (share: number) => void) => {
      const [street, near, close, passers, regulars, person, steps, traffic] = await Promise.all([
        loadStreet(id, detail, progress), detail > 0 ? loadNear(id, detail === 2 ? 0 : 1) : null, detail > 0 ? loadClose() : null, loadPassers(shrink), loadRegulars(shrink), loadPerson(who, shrink), loadWalk(who), PROMENADES.has(id) ? null : loadTraffic()]);
      return { street, near, close, passers, regulars, person, walk: steps, traffic };
    };
    travel(map, [{ slot: 0, name, look, kind: 'own' }], fetch, (art) => {
      const next: Afoot = new Afoot(stage, keys, sound, { map, me: { name, look }, from, through: by !== undefined, been: new Set(profile.stamps[id]), tet: festive(), touch, fresh: !walked, art }, {
        pause: () => pause({ stroll: true, quit: home }), photograph: () => photograph(goOn), seen: (place) => noted(map, place), places: () => places(next),
        nearing: ({ to }) => foresee(to.map), cross: ({ to, by: way }) => walk(to.map, to.place, way),
      }, governor);
      walked = true;
      return next;
    }, by && { again: true, going: GOING[by] }).catch((e: unknown) => lostWay(e, home));
  }

  const places = (there: Afoot): void => {
    if (paused || game !== there) return;
    paused = true;
    there.pause = true;
    keys.mode = 'menu';
    openPlaces(there.place, there.been, (n) => there.go(n), goOn);
  };

  const arrived = (map: number, bill: Bill): void => {
    const paid = Math.min(profile.coins, bill.fare);
    profile.coins -= paid;
    app.save();
    clearSigns();
    show(paidPage(app, map, bill, paid, (stars) => bill.real && online.ride('rate', { stars }), () => show(bookPage(app))));
    sound.play('coin');
  };

  const lostWay = (e: unknown, back: () => void): void => {
    console.error(e);
    hush();
    back();
    toast('Không tải được đường đua. Kiểm tra mạng rồi thử lại.');
  };

  /** Back on the road after a pause. */
  const goOn = (): void => {
    paused = false;
    if (!game) return;
    game.pause = false;
    keys.mode = game.mode;
    keys.online = game.online;
  };

  /** Everything stands still and the player walks round it. */
  const photograph = (closed: () => void): void => {
    if (!game || game.online) return;
    paused = true;
    game.pause = true;
    keys.mode = 'menu';
    const view = cameraPage(game, toast, () => sound.play('shutter'), () => {
      ui.classList.remove('shooting');
      closed();
    });
    ui.classList.add('shooting');
    ui.append(view);
    view.querySelector<HTMLElement>('.shutter')!.focus();
  };

  const pause = (ways: { ride?: boolean; stroll?: boolean; restart?: () => void; quit: () => void }): void => {
    if (paused || !game) return;
    paused = true;
    game.pause = true;
    keys.mode = 'menu';
    const { ride, stroll, restart, quit } = ways;
    openPause({
      online: game.online, ride: ride || stroll,
      resume: goOn,
      photograph: game.online ? undefined : () => photograph(() => {
        paused = false;
        pause(ways);
      }),
      restart: restart && (() => {
        paused = false;
        restart();
      }),
      settings: () => settings(goOn),
      quit: () => {
        paused = false;
        quit();
      },
    });
  };

  /** Escape, and a solo race in a tab nobody looks at. */
  const halt = (): void => {
    if (game instanceof Film) return;
    if (game && playing) document.querySelector<HTMLButtonElement>('.hud .pause')?.click();
  };

  /** Away for too long: the race went on, or ended, without this player. */
  const missed = (): void => {
    clearSigns();
    meet();
    toast('Mất mạng hơi lâu nên trận vừa rồi không tính cho bạn.');
  };

  /** Hands the run out for others to race against; it is stored once, however often that is asked for. */
  const challenge = (run: Run): (() => void) => {
    let stored: Promise<string> | null = null;
    const make = (): Promise<string> => {
      stored ??= postRun(run).then((id) => {
        count('challenge');
        return runLink(id);
      });
      stored.catch(() => (stored = null));
      return stored;
    };
    return () => openSend(make, (url) => hand(url, `Tôi chạy ${MAPS[run.map].name} hết ${raceTime(run.ms)}. Nhanh hơn được không?`, 'Đã chép link thách đấu'));
  };

  /** The own time in the table of the week; only the usual number of laps counts there. */
  const enlist = (run: Run | null, board: Board): Promise<number> | undefined => (run && run.points !== 0 && run.laps === MAPS[run.map].laps ? postTop(run, profile.rider, board) : undefined);

  /** After a trial: stars, and whatever it has done for the tasks of the day. */
  const tried = (n: number, raced: Game): void => {
    const { tally, points = 0 } = raced;
    const won = solve(profile, n, points);
    const daily = playDaily(profile.daily, dayOf(Date.now()), { map: TRIALS[n].map, finished: false, rank: 1, field: 1, ...tally });
    profile.stats.drift += tally.drift;
    profile.stats.nitros += tally.nitros;
    profile.coins += daily.coins;
    const titles = honour(profile);
    app.save();
    clearSigns();
    show(trialPage(app, n, {
      value: points, ...won, coins: won.coins + daily.coins + titles.coins,
      news: [...(titles.names.length ? [`Danh hiệu mới: ${titles.names.join(', ')}, thưởng ${digits(titles.coins)} xu`] : []), ...daily.lines],
    }));
    sound.play('coin');
  };

  const over = (setup: Plan, raced: Game, rows: ResultRow[], run: Run | null): void => {
    if (setup.trial !== undefined) return tried(setup.trial, raced);
    const slot = setup.entrants.find((e) => e.kind === 'own')!.slot;
    const at = rows.findIndex((r) => r.slot === slot);
    if (at < 0) return missed();
    const { ms } = rows[at];
    const photo = ms === null ? null : raced.photo();
    const def = MAPS[setup.map];
    const finished = ms !== null;
    /** Whoever was taken out has raced to their end too. */
    const caught = setup.mode === 'hunt' && rows[at].caught != null;
    const done = finished || rows[at].out === true || caught;
    const { board, early } = modeOf(setup.mode);
    const plain = counts(setup.mode) && !setup.rain;
    const usual = plain && setup.laps === def.laps;
    const day = dayOf(Date.now());
    const { tally } = raced;
    const daily = playDaily(profile.daily, day, { map: setup.map, finished: finished || caught, rank: at + 1, field: rows.length, ...tally });
    const twice = (finished || early === true) && setup.map === streetOf(day);
    if (finished || early || caught) {
      if (profile.races === 0) count('first');
      profile.races++;
      count('race');
    }
    const { stats } = profile;
    const friends = setup.net !== undefined && setup.entrants.some((e) => e.kind === 'remote');
    const first = done && at === 0;
    if (first && rows.length > 1 && !setup.rival) stats.wins++;
    if (first && friends) stats.rooms++;
    if (setup.rival && ms !== null && ms < setup.rival.run.ms) stats.duels++;
    if (finished) stats.metres += setup.laps * trackOf(setup.map).span;
    stats.drift += tally.drift;
    stats.nitros += tally.nitros;
    // Only a plain race tells how somebody drives.
    if (setup.skill === null && ms !== null && setup.mode === 'race' && !setup.net) {
      const second = rows[1]?.ms ?? null;
      profile.form = nextForm(profile.form, at + 1, rows.length, at === 0 && second !== null ? second / ms - 1 : 0);
    }
    const { points } = raced;
    const standing = setup.net ? told : setup.cup && cup ? cup.add(rows) : null;
    const last = standing !== null && standing.leg === standing.legs;
    if (setup.cup) {
      choice = { ...choice, map: RANDOM };
      if (last) cup = null;
    }
    const pay = points === undefined ? reward({ level: def.level, rank: at + 1, distance: setup.laps / def.laps, online: setup.net !== undefined, finished: done }) : forPoints(points, finished);
    const coins = daily.coins + tally.luck * LUCK + (twice ? 2 : 1) * pay;
    const past = raced.setup.past;
    if (run && plain) keepRun(store, run);
    const { record: faster, medal, bonus } = award(profile, def.id, coins, usual ? ms : null);
    const record = points === undefined || !board || board === 'race' ? faster : setup.laps === def.laps && tops(profile, board, def.id, points);
    if (usual && ms !== null && (setup.day !== undefined || setup.map === streetOf(day))) noteDay(profile.days, setup.day ?? day, ms, day);
    const teamOf = (who: number): number => setup.entrants.find((e) => e.slot === who)?.team ?? 0;
    const teams = setup.mode === 'team' ? { score: teamScore(rows, teamOf), of: teamOf } : undefined;
    const together = teams && done && teams.score[teamOf(slot)] > teams.score[1 - teamOf(slot)] ? TEAM_COINS : 0;
    profile.coins += together;
    const titles = honour(profile);
    const place = standing ? standing.table.findIndex((s) => s.slot === slot) + 1 : 0;
    const won = last ? prize(place, standing.legs, setup.net !== undefined) : 0;
    const purse = profile.coins;
    profile.coins += won;
    app.save();
    clearSigns();
    const toRoom = (): void => meet();
    /** Whoever has come in during the race stands in the table too. */
    const lookOf = (who: number): Look => (setup.net && room?.seats.find((s) => s.slot === who)?.look) || setup.entrants.find((e) => e.slot === who)?.look || profile.look;
    const honours = last ? podiumPage(app, { standing, slot, looks: standing.table.map((s) => lookOf(s.slot)), coins: won, back: toRoom, out: home }) : null;
    const { clip } = raced.highlights ?? { clip: null };
    const page = resultPage({
      map: setup.map, rows, slot, coins: coins + bonus + together + titles.coins, purse, record, points, cup: standing ?? undefined, teams,
      news: [...(together ? [`Đội ${TEAMS[teamOf(slot)].name} thắng, thưởng ${digits(together)} xu`] : []), ...(setup.rival ? [verdict(ms, setup.rival.run)] : past && ms !== null ? [verdict(ms, { name: 'lượt cũ', ms: past.ms })] : []), ...(titles.names.length ? [`Danh hiệu mới: ${titles.names.join(', ')}, thưởng ${digits(titles.coins)} xu`] : []), ...(medal ? [`Huy chương ${MEDALS[medal - 1].toLowerCase()}, thưởng ${digits(bonus)} xu`] : []), ...(tally.luck ? [`Nhặt ${tally.luck} lì xì: +${tally.luck * LUCK} xu`] : []), ...(twice ? ['Đường của ngày: xu thưởng nhân đôi'] : []), ...daily.lines],
      medal,
      goal: usual ? nextGoal(def.id, profile.best[def.id]) : undefined,
      week: board && (plain || points !== undefined) ? enlist(run, board) : undefined,
      table: () => show(topPage(app, setup.map, () => show(page), board)),
      challenge: run && plain ? challenge(run) : undefined,
      brag: ms === null || !photo || points !== undefined ? undefined : () => void openBrag(photo, {
        name: profile.name, map: setup.map, laps: setup.laps, ms, rank: at + 1, field: rows.length, vehicle: CARS[profile.look[0]].name, record,
      }, toast),
      film: clip ? () => film(setup, raced, clip, points !== undefined ? `${digits(points)} điểm` : ms !== null ? `${rows.length > 1 ? `Về ${at === 0 ? 'nhất' : at === 1 ? 'nhì' : `thứ ${at + 1}`}, ` : ''}${raceTime(ms)}` : clip.words, () => show(page)) : undefined,
      again: honours ? { label: 'Lên bục', go: () => show(honours()) } : setup.cup ? { label: `Chặng ${standing!.leg + 1}`, go: () => app.start() } : setup.net ? { label: 'Về phòng', go: toRoom } : { label: 'Đua lại', go: () => race({ ...setup, again: true }) },
      other: setup.net || setup.cup || setup.rival ? undefined : () => race({ ...setup, map: swift, laps: MAPS[swift].laps, again: false }),
      out: setup.net ? { label: 'Rời phòng', go: home } : setup.rival || setup.quick ? { label: 'Trang chính', go: home } : { label: 'Về phòng', go: toRoom },
      ready: honours ? () => show(honours()) : setup.net && (() => {
        toRoom();
        if (!view().host) online.ready(true);
      }),
    });
    show(page);
    if (!setup.net && !setup.cup && !setup.rival) foresee(swift);
    sound.play('coin');
  };

  // --- the line to the service ------------------------------------------------------------------------------------------

  online.on('status', (s) => {
    const lost = line === 'retrying';
    line = s;
    if (s === 'retrying') voice.lost();
    if (s === 'closed' && inviting) {
      inviting = false;
      toast('Không nối được máy chủ nên chưa mời được. Đua với máy thì vẫn chơi được.');
    }
    if (!game?.online) return;
    if (s === 'retrying') game.hud.say('Mất mạng, đang nối lại…', 60_000);
    else if (s === 'open' && lost) game.hud.say('Đã nối lại');
  });
  online.on('joined', (e) => {
    if (seat?.room === e.room && seat.slot === e.slot) return voice.back();
    voice.off();
    seat = { room: e.room, slot: e.slot };
    room = null;
    talk.seat = e.slot;
    history.replaceState(null, '', `#/phong/${e.room}`);
    if (inviting) void share(e.room);
    inviting = false;
    if (!screen?.refresh) meet();
  });
  online.on('err', () => (inviting = false));
  online.on('ice', ({ servers }) => voice.ice(servers));
  online.on('signal', (call) => void voice.signal(call));
  online.on('emote', ({ slot, n }) => screen?.emote?.(slot, n));
  online.on('room', (r) => {
    const before = room?.seats.length ?? 1;
    const moved = room?.map !== r.map;
    // Somebody else's choice, or that of a room that was there before: this player goes on from it.
    if (!room || r.host !== seat?.slot) choice = { map: r.map, laps: r.laps, mode: modeOf(r.mode).id, rain: r.rain, cup: r.cup };
    // After a leg of a cup the service leaves the next street to chance.
    else if (r.leg !== room.leg) choice = { ...choice, map: r.map };
    if (r.seats.length > 1) cup = null;
    room = r;
    if (seat) voice.room(seat.slot, r.seats.filter((s) => s.voice).map((s) => s.slot));
    offerTalk();
    if (moved && !game && !dancing) foreseeRoom();
    const mine = r.seats.find((s) => s.slot === seat?.slot);
    if (game && !game.online && r.seats.length > before) game.hud.say(`${r.seats[r.seats.length - 1].name} vừa vào phòng`);
    // The result comes right before the room is free again; without one this player was not in the race any more.
    if (game?.online && playing && mine && !mine.racing) missed();
  });
  online.on('result', (e) => (told = e.cup));
  online.on('load', (e) => {
    if (!seat || !room) return;
    const own = seat.slot;
    const { seats } = room;
    const entrants = e.grid.flatMap((slot): Entrant[] => {
      const s = seats.find((v) => v.slot === slot);
      return s ? [{ slot, name: s.name, look: s.look, kind: slot === own ? 'own' : 'remote', team: s.team }] : [];
    });
    if (entrants.some((v) => v.kind === 'own')) race({ map: e.map, laps: e.laps, skill: 0, mode: modeOf(e.mode).id, rain: e.rain, entrants, net: { online, race: e.race, it: e.it } });
  });
  online.on('left', ({ reason }) => {
    if (!seat) return;
    const racing = game !== null && !game.online;
    voice.off();
    seat = room = null;
    forgetLink();
    if (racing) return; // a race against computer drivers needs no room
    clearSigns();
    party = cup = null;
    meet(REASONS[reason] ?? '');
  });

  /** Somebody's run, sent as a link: first who asks for what, then the name and the driver. */
  const duel = async (id: string): Promise<void> => {
    clearSigns();
    leaveSeat();
    const waiting = waitPage('Đang mở lời thách đấu…');
    show(waiting);
    const gone = (text: string): void => {
      if (screen !== waiting) return;
      home();
      toast(text);
    };
    let run: Run | null;
    try {
      run = await getRun(id);
    } catch {
      return gone('Không nối được máy chủ nên chưa mở được lời thách đấu. Thử lại sau nhé.');
    }
    if (!run) return gone('Lời thách đấu này không còn nữa.');
    if (!usable(run)) return gone('Đường này vừa được sửa nên lượt chạy cũ không dùng được nữa.');
    if (screen === waiting) meetRival(run);
  };

  const meetRival = (run: Run): void => {
    const ask = (): void => show(challengePage(run, () => (profile.name ? choose() : show(namePage(app, choose))), home));
    const choose = (): void => show(driverPage(app, () => {
      count('accept');
      race({
        map: run.map, laps: run.laps, skill: 0, mode: 'race', rival: { run },
        entrants: [{ slot: 0, name: profile.name, look: [...profile.look] as Look, kind: 'own' }, { slot: 1, name: run.name, look: run.look, kind: 'ghost' }],
      });
    }, ask, 'Vào đua'));
    ask();
  };

  const joinFromLink = (): boolean => {
    const run = location.hash.startsWith('#/thach-dau/') ? runId(location.hash) : null;
    if (run) {
      void duel(run);
      return true;
    }
    const code = location.hash.startsWith('#/phong/') ? codeFrom(location.hash) : null;
    if (!code || seat?.room === code) return false;
    leaveSeat();
    show(driverPage(app, () => {
      forgetLink();
      meet(`Đang vào phòng ${code}…`);
      app.enter(code);
    }, () => {
      forgetLink();
      home();
    }));
    return true;
  };

  // --- window -----------------------------------------------------------------------------------------------------------

  keys.onCommand = (command) => {
    if (document.querySelector('dialog')) return;
    if (command === 'pause') game instanceof Film ? game.quit() : halt();
    else if (command === 'talk' || command === 'wave' || command === 'dance' || command === 'places') {
      if (!(game instanceof Afoot) || !playing) return;
      if (command === 'places') places(game);
      else if (command === 'talk') game.talk();
      else game.do(command);
    } else if (command === 'yes' || command === 'no') (game as Partial<Ride> | null)?.answer?.(command === 'yes');
    else if (command === 'view') look();
    else if (command === 'mic') room && !room.open && void voice.toggle();
    else if (command === 'ready') screen?.ready?.();
    else screen?.back?.();
  };

  keys.onEmote = (n) => {
    if (!document.querySelector('dialog')) app.emote(n);
  };

  const pad = new Pad(keys, {
    way(key) {
      const at = document.activeElement;
      const by = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
      // The browser moves these for a real key only.
      if (by && at instanceof HTMLInputElement && at.type === 'range') {
        by > 0 ? at.stepUp() : at.stepDown();
        at.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (by && at instanceof HTMLSelectElement) {
        at.selectedIndex = (at.selectedIndex + by + at.length) % at.length;
        at.dispatchEvent(new Event('change', { bubbles: true }));
      } else type(key);
    },
    yes() {
      const at = document.activeElement;
      if (type('Enter') || !(at instanceof HTMLElement) || at === document.body) return;
      if (at instanceof HTMLInputElement && at.type === 'text') at.form?.requestSubmit();
      else at.click();
    },
    back() {
      const sign = [...document.querySelectorAll('dialog')].at(-1);
      sign ? sign.close() : type('Escape');
    },
    look: (x, y) => game instanceof Ride ? game.look(x) : game instanceof Afoot && game.look(x, y),
  });
  /** As if this key had been pressed. True if somebody has made use of it. */
  const type = (key: string): boolean => !(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  addEventListener('keydown', (e) => {
    sound.unlock();
    const sign = [...document.querySelectorAll('dialog')].at(-1);
    if (sign) return void roam(sign, e);
    if (skip && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      // The one that chose the street may still be held.
      return e.repeat ? undefined : skip();
    }
    if (game) return;
    if (e.key === 'Escape') return screen?.back?.();
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (!(e.target instanceof HTMLInputElement && e.target.type === 'text')) screen?.key?.(e);
    const to = e.defaultPrevented ? null : roam(ui, e, screen?.focus);
    if (to) screen?.moved?.(to);
  });
  addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (e.pointerType !== 'touch' || touch) return;
    // A laptop with a touch screen: the thumbs appear with the first touch.
    touch = true;
    if (game && playing) {
      game.thumbs = true;
      thumbs();
    }
  });
  ui.addEventListener('click', (e) => {
    const at = e.target as Element;
    if (at.closest('button')) sound.play('click');
    // A street or a driver is picked: the next Enter goes on.
    if (at.closest('.stone, .pick')) screen?.focus?.focus({ preventScroll: true });
  });
  addEventListener('click', widen);
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) whole = false;
  });
  const reshape = (): void => {
    refit();
    place();
    const at = document.activeElement;
    if (at instanceof HTMLInputElement && at.type === 'text') at.scrollIntoView({ block: 'nearest' });
  };
  addEventListener('resize', reshape);
  // A keyboard that lies over the page tells only these.
  for (const type of ['resize', 'scroll'] as const) window.visualViewport?.addEventListener(type, reshape);
  holdZoom(document);
  // A text field takes and gives back the keyboard.
  for (const type of ['focusin', 'focusout'] as const) page.addEventListener(type, () => setTimeout(reshape));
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
  let dragged: [number, number] | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    dragged = display.at(e.clientX, e.clientY);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragged === null) return;
    const at = display.at(e.clientX, e.clientY);
    const dx = at[0] - dragged[0];
    if (!game) garage.drag(dx);
    else if (game instanceof Ride) game.look(dx);
    else if (game instanceof Afoot) game.look(dx, at[1] - dragged[1]);
    dragged = at;
  });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, () => (dragged = null));

  canvas.addEventListener('wheel', (e) => {
    if (!(game instanceof Afoot)) return;
    e.preventDefault();
    game.zoom(Math.exp(Math.sign(e.deltaY) * 0.1));
  }, { passive: false });

  canvas.addEventListener('webglcontextlost', () => {
    toast('Trình duyệt vừa ngắt đồ họa, đang tải lại…');
    setTimeout(() => location.reload(), 1500);
  });

  const fpsBox = h('p', { class: 'fps', hidden: !profile.settings.fps });
  page.append(fpsBox);
  let before = 0;
  let counted = 0;
  let since = 0;
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const ms = now - before;
    before = now;
    if (!document.hidden) pad.step(navigator.getGamepads?.() ?? [], Math.min(0.1, Math.max(0, ms) / 1000));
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

  const today = dayOf(Date.now());
  if (profile.seen !== today) {
    count('visit');
    count(profile.seen === 0 && !profile.name ? 'new' : 'back');
    profile.seen = today;
    saveProfile(store, profile);
  }
  const enter = (): void => {
    if (!joinFromLink()) home();
  };
  if (profile.name || location.hash.startsWith('#/thach-dau/')) {
    garage.show(profile);
    enter();
  } else {
    show(namePage(app, enter));
  }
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

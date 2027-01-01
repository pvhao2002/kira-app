import type { Mode } from '../input';
import type { Online } from '../net/online';
import type { PartyView } from '../party';
import type { Order } from '../ride';
import type { Profile } from '../shop/profile';
import type { Sound } from '../sound';
import type { Talk } from './talk';
import type { Garage } from '../view/garage';
import type { Rules } from './rules';

/** One page of the interface, laid over the 3D picture. */
export interface Screen {
  el: HTMLElement;
  mode?: Mode;
  /** For typing: on a phone this page stays as the phone is held. */
  upright?: boolean;
  /** Part of the page that is left free for the vehicle or the people. */
  stand?: HTMLElement;
  /** Backspace, Escape and the back sign. */
  back?: () => void;
  /** F5. */
  ready?: () => void;
  /** Any key first comes here; what it does not take, `roam` gets. */
  key?: (e: KeyboardEvent) => void;
  /** The arrows have brought the keyboard to this button. */
  moved?: (to: HTMLElement) => void;
  /** What gets the keyboard first. */
  focus?: HTMLElement;
  leave?: () => void;
  /** The street it leads to, so that its files can come early. */
  street?: number;
  /** Set on the page of the room, which follows every change by itself. */
  /** Somebody in the room shows a face. */
  emote?(slot: number, n: number): void;
  refresh?: () => void;
}

/** What the pages need from the program around them. */
export interface App {
  readonly profile: Profile;
  readonly online: Online;
  readonly garage: Garage;
  readonly sound: Sound;
  /** The microphone, for the bar of the room. */
  readonly talk: Talk;
  /** The seats of those who speak right now. */
  speaking(): number[];
  save(): void;
  show(screen: Screen): void;
  toast(text: string): void;
  home(): void;
  /** The room this player is in, as it is now. */
  party(): PartyView;
  /** To the room; opens one when there is none. */
  meet(): void;
  /** Opens the room to others, if it is not open yet, and hands out its link. */
  invite(): void;
  /** Into someone else's room: by its code, or with null into any that is waiting for people. */
  enter(code: string | null): void;
  /** Out of the room, back to the menu. */
  leaveRoom(): void;
  /** The host's choice; `RANDOM` leaves the street to chance. */
  choose(map: number, laps: number): void;
  /** Shows a face to everyone around. */
  emote(n: number): void;
  /** The host's choice of how it is played. */
  rules(rules: Rules): void;
  /** `skill` of the computer drivers, if not as the player has set it. */
  start(skill?: number): void;
  /** Straight into a race against computer drivers, on a short street drawn by lot. */
  quick(): void;
  /** Against computer drivers on the street of today, or of a day that has gone by. */
  today(day?: number): void;
  /** One of `TRIALS`. */
  trial(n: number, again?: boolean): void;
  /** Against the run with this id. */
  duel(run: string): void;
  /** Taken along if there is an order, otherwise out to look for passengers. */
  ride(map: number, order?: Order): void;
  /** Out on foot, beginning at one of the places of that street. */
  walk(map: number, from: number): void;
  /** This street comes next, so its files may come early. */
  ahead(map: number): void;
  settings(): void;
  help(): void;
}

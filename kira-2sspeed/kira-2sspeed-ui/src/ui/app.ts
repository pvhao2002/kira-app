import type { Mode } from '../input';
import type { Online, RoomView } from '../net/online';
import type { Profile } from '../shop/profile';
import type { Sound } from '../sound';
import type { Garage } from '../view/garage';

/** One page of the interface, laid over the 3D picture. */
export interface Screen {
  el: HTMLElement;
  mode?: Mode;
  /** Part of the page that is left free for the car. */
  stand?: HTMLElement;
  /** Backspace, Escape and the back sign. */
  back?: () => void;
  /** F5. */
  ready?: () => void;
  key?: (e: KeyboardEvent) => void;
  /** What gets the keyboard first. */
  focus?: HTMLElement;
  leave?: () => void;
}

/** What the pages need from the program around them. */
export interface App {
  readonly profile: Profile;
  readonly online: Online;
  readonly garage: Garage;
  readonly sound: Sound;
  /** The seat this player has in a room, and the room as last heard of. */
  readonly seat: { room: string; slot: number } | null;
  readonly room: RoomView | null;
  save(): void;
  show(screen: Screen): void;
  toast(text: string): void;
  home(): void;
  solo(map: number, laps: number, skill: number): void;
  /** Dials the service unless the line is open already. */
  dial(): void;
  /** Leaves the room and waits on the online page. */
  leaveRoom(): void;
  settings(): void;
  help(): void;
}

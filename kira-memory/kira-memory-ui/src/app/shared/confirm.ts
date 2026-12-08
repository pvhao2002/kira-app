import {A11yModule} from '@angular/cdk/a11y';
import {Component, HostListener, inject, Injectable, signal} from '@angular/core';

export interface ConfirmRequest {
  title: string;
  detail?: string;
  /** Thumbnails of what the action touches (at most a few are shown). */
  thumbs?: string[];
  action: string;
  danger?: boolean;
}

/** In-app confirmation, in place of the browser's grey confirm(): `await confirm.ask({...})`. */
@Injectable({providedIn: 'root'})
export class Confirm {
  readonly open = signal<ConfirmRequest | null>(null);
  private answer?: (yes: boolean) => void;

  ask(req: ConfirmRequest): Promise<boolean> {
    this.answer?.(false);
    this.open.set(req);
    return new Promise(resolve => (this.answer = resolve));
  }

  reply(yes: boolean) {
    this.open.set(null);
    const answer = this.answer;
    this.answer = undefined;
    answer?.(yes);
  }
}

/** Rendered once at the root; shows the open request as a sheet. */
@Component({
  selector: 'app-confirm-host',
  imports: [A11yModule],
  template: `
    @if (confirm.open(); as req) {
      <div class="backdrop" (click)="confirm.reply(false)"></div>
      <section class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-detail"
               cdkTrapFocus [cdkTrapFocusAutoCapture]="true">
        @if (req.thumbs?.length) {
          <div class="thumbs" aria-hidden="true">
            @for (t of req.thumbs!.slice(0, 4); track t) { <img [src]="t" alt=""> }
            @if (req.thumbs!.length > 4) { <span>+{{ req.thumbs!.length - 4 }}</span> }
          </div>
        }
        <h2 id="confirm-title">{{ req.title }}</h2>
        @if (req.detail) { <p id="confirm-detail" class="muted">{{ req.detail }}</p> }
        <div class="actions">
          <button class="btn" type="button" (click)="confirm.reply(false)" cdkFocusInitial>Thôi</button>
          <button class="btn primary" [class.danger-fill]="req.danger" type="button" (click)="confirm.reply(true)">{{ req.action }}</button>
        </div>
      </section>
    }
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 90; background: rgb(60 8 22 / .55); }
    .sheet { position: fixed; z-index: 91; left: 50%; top: 50%; translate: -50% -50%; width: min(420px, calc(100vw - 32px));
      display: grid; gap: 10px; padding: 22px; border-radius: 24px; background: var(--paper); box-shadow: var(--shadow);
      animation: in .25s cubic-bezier(.22, 1, .36, 1); }
    h2 { margin: 0; font-size: 19px; line-height: 1.35; }
    p { margin: 0; text-wrap: pretty; }
    .thumbs { display: flex; gap: 6px; align-items: center; }
    .thumbs img { width: 56px; height: 56px; border-radius: 10px; object-fit: cover; background: var(--blush); }
    .thumbs span { font-weight: 600; color: var(--mauve); }
    .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
    .danger-fill { background: var(--danger); border-color: var(--danger); }
    .danger-fill:hover { background: #912018; border-color: #912018; }
    @keyframes in { from { opacity: 0; scale: .96; } }
    @media (max-width: 560px) {
      .sheet { top: auto; bottom: 0; translate: -50% 0; width: 100%; border-radius: 24px 24px 0 0;
        padding-bottom: calc(22px + env(safe-area-inset-bottom)); }
      .actions .btn { flex: 1; }
    }
  `
})
export class ConfirmHost {
  protected confirm = inject(Confirm);

  @HostListener('document:keydown.escape')
  protected escape() {
    if (this.confirm.open()) this.confirm.reply(false);
  }
}

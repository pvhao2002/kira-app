import {Component, HostListener, inject, input, OnInit, output, signal} from '@angular/core';
import {A11yModule} from '@angular/cdk/a11y';
import {Observable} from 'rxjs';
import {Api, errorMessage, Filter, Media} from '../../core/api';
import {AuthStore} from '../../core/auth';

/** What changed while the popup was open, for the gallery to re-fold the tile. */
export interface SimilarResult { changed: boolean; splitOff: Media[]; }

@Component({
  selector: 'app-similar-dialog',
  imports: [A11yModule],
  template: `
    <div class="backdrop" (click)="close()"></div>
    <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="similar-title" cdkTrapFocus [cdkTrapFocusAutoCapture]="true">
      <header>
        <h2 id="similar-title" class="script">{{ members().length || tile().similarCount }} ảnh tương tự</h2>
        <button class="btn ghost" type="button" (click)="close()" aria-label="Đóng">✕</button>
      </header>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (loading()) { <p class="muted">Đang mở…</p> }
      <ul class="members">
        @for (m of members(); track m.id) {
          <li>
            <img [src]="m.url" [style.background-image]="'url(' + m.thumbUrl + ')'" alt="{{ m.caption || 'Kỷ niệm' }}"
                 loading="lazy" decoding="async" [style.aspect-ratio]="m.width && m.height ? m.width + ' / ' + m.height : null">
            <div class="meta">
              <span>{{ when(m.takenAt) }}@if (m.width && m.height) { · {{ m.width }}×{{ m.height }} }</span>
              @if (m.caption) { <span class="caption script">{{ m.caption }}</span> }
              @if (auth.isAdmin()) {
                <span class="row">
                  <button class="btn" type="button" [disabled]="busy()" (click)="split(m)">Không giống</button>
                  <button class="btn danger" type="button" [disabled]="busy()" (click)="remove(m)">Xoá</button>
                </span>
              }
            </div>
          </li>
        }
      </ul>
    </section>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 16px; }
    .backdrop { position: absolute; inset: 0; background: rgb(60 8 22 / .6); }
    .dialog { position: relative; width: min(760px, 100%); max-height: 100%; overflow: auto; display: grid; gap: 14px;
      padding: 18px 20px 20px; background: var(--paper); border-radius: 24px; box-shadow: var(--shadow); }
    header { display: flex; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 34px; color: var(--rose-deep); }
    .members { list-style: none; margin: 0; padding: 0; display: grid; gap: 18px; }
    .members li { display: grid; gap: 8px; }
    /* The cached thumbnail shows behind the original until it arrives. */
    .members img { width: 100%; max-height: 60vh; object-fit: contain; background: #2a0a13 center / contain no-repeat; border-radius: 6px; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; color: var(--mauve); font-size: 14px; }
    .caption { color: var(--wine); font-size: 22px; }
    .row { display: flex; gap: 8px; margin-left: auto; }
    @media (max-width: 560px) {
      :host { place-items: end stretch; padding: 0; }
      .dialog { width: 100%; max-height: 92vh; border-radius: 24px 24px 0 0; padding-bottom: calc(20px + env(safe-area-inset-bottom)); }
    }
  `
})
export class SimilarDialog implements OnInit {
  private api = inject(Api);
  protected auth = inject(AuthStore);
  /** The folded tile that was clicked. */
  readonly tile = input.required<Media>();
  /** The list it came from: members are counted within it. */
  readonly filter = input.required<Filter>();
  readonly closed = output<SimilarResult>();

  protected members = signal<Media[]>([]);
  protected loading = signal(true);
  protected busy = signal(false);
  protected error = signal('');
  private changed = false;
  private splitOff: Media[] = [];

  ngOnInit() {
    // shortcut: shows the newest 100 members; page through them if a group ever grows past that.
    this.api.media(this.filter(), null, 100, this.tile().similarGroup ?? undefined).subscribe({
      next: page => {
        this.members.set(page.items);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(errorMessage(err, 'Không tải được ảnh tương tự'));
        this.loading.set(false);
      }
    });
  }

  @HostListener('document:keydown.escape')
  protected close() {
    if (!this.busy()) this.closed.emit({changed: this.changed, splitOff: this.splitOff});
  }

  protected split(m: Media) {
    this.run(this.api.notSimilar(m.id), m, updated => this.splitOff.push(updated));
  }

  protected remove(m: Media) {
    if (!confirm('Xoá ảnh này? Ảnh sẽ bị xoá khỏi nơi lưu trữ và không khôi phục được.')) return;
    this.run(this.api.deleteMedia(m.id), m, () => {});
  }

  private run<T>(call: Observable<T>, m: Media, done: (result: T) => void) {
    this.busy.set(true);
    this.error.set('');
    call.subscribe({
      next: result => {
        done(result);
        this.changed = true;
        this.members.update(list => list.filter(x => x.id !== m.id));
        this.busy.set(false);
      },
      error: err => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      }
    });
  }

  private format = new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh'
  });
  protected when = (iso: string) => this.format.format(new Date(iso));
}

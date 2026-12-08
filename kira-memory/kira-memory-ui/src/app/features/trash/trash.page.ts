import {Component, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {Observable} from 'rxjs';
import {Api, errorMessage, Media} from '../../core/api';
import {Confirm} from '../../shared/confirm';

const KEEP_DAYS = 30;
const DAY = 86_400_000;

/** Days before the server purges an item trashed at `deletedAt` (at least 0). */
export function daysLeft(deletedAt: string, now = Date.now()): number {
  return Math.max(0, KEEP_DAYS - Math.floor((now - Date.parse(deletedAt)) / DAY));
}

/** What was moved to the trash in the last 30 days: bring it back or delete it for good. */
@Component({
  selector: 'app-trash-page',
  imports: [RouterLink],
  template: `
    <header>
      <a class="btn ghost" routerLink="/">‹ Về trang ảnh</a>
      <h1 class="script">Thùng rác</h1>
      <p class="muted">Kỷ niệm ở đây được giữ {{ keep }} ngày rồi mới tự xoá hẳn.</p>
    </header>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (items(); as list) {
      @if (list.length) {
        <div class="bar">
          <span class="muted">{{ list.length }} kỷ niệm</span>
          <button class="btn ghost danger" type="button" [disabled]="busy()" (click)="purge(list)">Xoá vĩnh viễn tất cả…</button>
        </div>
        <ul class="grid">
          @for (m of list; track m.id) {
            <li>
              <img [src]="m.thumbUrl" alt="" loading="lazy">
              <small class="muted">{{ m.deletedAt ? left(m.deletedAt) : '' }}</small>
              <span class="row">
                <button class="btn" type="button" [disabled]="busy()" (click)="restore(m)">Khôi phục</button>
                <button class="btn ghost danger" type="button" [disabled]="busy()" (click)="purge([m])"
                        aria-label="Xoá vĩnh viễn">Xoá hẳn</button>
              </span>
            </li>
          }
        </ul>
      } @else {
        <p class="empty">Thùng rác trống. Không có kỷ niệm nào sắp bị xoá ❤</p>
      }
    } @else if (!error()) {
      <p class="muted">Đang mở thùng rác…</p>
    }
  `,
  styles: `
    :host { display: block; max-width: 960px; margin: 0 auto; padding: 20px 20px 120px; }
    header { display: grid; gap: 4px; justify-items: start; }
    h1 { margin: 0; font-size: 46px; color: var(--rose-deep); }
    header p { margin: 0; }
    .bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 24px 0 14px; }
    .grid { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 140px), 1fr)); }
    li { display: grid; gap: 6px; padding: 8px 8px 10px; border-radius: 18px; background: var(--paper); box-shadow: var(--shadow); }
    img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px; background: var(--blush); filter: saturate(.6); }
    .row { display: flex; flex-wrap: wrap; gap: 6px; }
    .row .btn { flex: 1 0 auto; min-height: 36px; padding: 0 10px; white-space: nowrap; }
    .empty { margin-top: 40px; text-align: center; color: var(--mauve); }
  `
})
export class TrashPage {
  private api = inject(Api);
  private confirm = inject(Confirm);
  protected keep = KEEP_DAYS;
  protected items = signal<Media[] | null>(null);
  protected busy = signal(false);
  protected error = signal('');

  constructor() {
    this.load();
  }

  protected left(deletedAt: string) {
    const n = daysLeft(deletedAt);
    return n ? `Còn ${n} ngày` : 'Sắp xoá hẳn';
  }

  protected restore(m: Media) {
    this.run(this.api.restoreMedia([m.id]));
  }

  protected async purge(list: Media[]) {
    const one = list.length === 1;
    const yes = await this.confirm.ask({
      title: one ? 'Xoá vĩnh viễn kỷ niệm này?' : `Xoá vĩnh viễn ${list.length} kỷ niệm?`,
      detail: 'Ảnh và video sẽ bị xoá khỏi nơi lưu trữ, không lấy lại được nữa.',
      thumbs: list.map(m => m.thumbUrl), action: 'Xoá vĩnh viễn', danger: true
    });
    // The list holds at most 200 items, which is the purge call's limit.
    if (yes) this.run(this.api.purge(list.map(m => m.id)));
  }

  private load() {
    this.api.trash().subscribe({
      next: r => {
        this.items.set(r.items);
        this.busy.set(false);
      },
      error: err => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      }
    });
  }

  /** Runs a change, then reloads: a purge that stops at a storage error has still deleted some. */
  private run(call: Observable<unknown>) {
    this.busy.set(true);
    this.error.set('');
    call.subscribe({
      next: () => this.load(),
      error: err => {
        this.error.set(errorMessage(err));
        this.load();
      }
    });
  }
}

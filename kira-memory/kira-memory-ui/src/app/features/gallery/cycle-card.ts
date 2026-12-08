import {Component, computed, HostListener, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Observable} from 'rxjs';
import {Api, Cycle, errorMessage} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {Confirm} from '../../shared/confirm';
import {cycleState} from '../../core/cycle';
import {addDays, isoDay, parseDay, todayInVietnam, viDay} from '../../core/since';

/** "Ngày dâu của Em": counts down to her next period from the start days either of us logs. */
@Component({
  selector: 'app-cycle-card',
  imports: [FormsModule],
  template: `
    <div class="top">
      <h2><span aria-hidden="true">🍓</span> Ngày dâu của {{ auth.isAdmin() ? 'Em' : 'mình' }}</h2>
      @if (starts() && state().kind !== 'none') {
        <button class="btn ghost toggle" type="button" aria-controls="cycle-log" [attr.aria-expanded]="expanded()"
                (click)="open.update(v => !v)">{{ expanded() ? 'Thu gọn' : 'Ghi ngày' }}</button>
      }
    </div>
    @if (starts(); as list) {
      <p class="head script">{{ text().head }}</p>
      <p class="muted detail">{{ text().detail }}</p>
      @if (soon()) { <p class="note">Sắp tới rồi, nhớ giữ ấm nha ❤</p> }
      @if (expanded()) {
        <div id="cycle-log" class="log">
          <div class="actions">
            @if (state().kind !== 'during') {
              <button class="btn primary" type="button" [disabled]="busy()" (click)="logToday()">Hôm nay đến rồi</button>
            }
            <button class="btn" type="button" [disabled]="busy()" (click)="logDaysAgo(1)">Hôm qua</button>
            <button class="btn" type="button" [disabled]="busy()" (click)="logDaysAgo(2)">2 ngày trước</button>
          </div>
          <form (ngSubmit)="log(other)">
            <label class="sr-only" for="cycle-day">Ngày bắt đầu kỳ</label>
            <input id="cycle-day" class="input" type="date" name="day" min="2018-06-14" [max]="today()" [(ngModel)]="other">
            <button class="btn" type="submit" [disabled]="busy() || !other">{{ other ? 'Ghi ngày ' + day(other) : 'Ghi ngày khác' }}</button>
          </form>
          @if (list.length) {
            <details>
              <summary>Các lần đã ghi</summary>
              <ul>
                @for (d of list; track d) {
                  <li>{{ day(d) }}
                    <button class="btn ghost" type="button" [disabled]="busy()" (click)="remove(d)" [attr.aria-label]="'Xoá ngày ' + day(d)">✕</button>
                  </li>
                }
              </ul>
            </details>
          }
        </div>
      }
    } @else if (!error()) {
      <p class="muted">Đang mở lịch…</p>
    }
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
  `,
  styles: `
    .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    h2 { margin: 0; font-size: 15px; font-weight: 600; color: var(--mauve); }
    p { margin: 0; }
    .toggle { min-height: 32px; padding: 0 12px; font-size: 14px; color: var(--rose-deep); }
    .head { font-size: 28px; line-height: 1.15; color: var(--wine); }
    .detail { font-size: 14px; }
    .note { color: var(--rose-deep); font-weight: 600; }
    .log { display: grid; gap: 8px; margin-top: 8px; padding-top: 10px; border-top: 1px dashed var(--blush); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    form { display: flex; flex-wrap: wrap; gap: 8px; }
    .input { width: auto; padding: 6px 10px; }
    details { font-size: 14px; }
    summary { cursor: pointer; color: var(--mauve); }
    ul { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 2px 14px; }
    li { display: flex; align-items: center; }
    li .btn { padding: 0 8px; }
  `
})
export class CycleCard {
  private api = inject(Api);
  private confirm = inject(Confirm);
  protected auth = inject(AuthStore);
  protected today = signal(isoDay(todayInVietnam()));
  protected starts = signal<string[] | null>(null);
  protected state = computed(() => cycleState(this.starts() ?? [], parseDay(this.today())));
  protected soon = computed(() => {
    const s = this.state();
    return s.kind === 'before' && s.daysLeft <= 3;
  });
  protected text = computed(() => {
    const s = this.state();
    switch (s.kind) {
      case 'none':
        return {head: 'Chưa ghi ngày nào', detail: 'Ghi ngày bắt đầu kỳ gần nhất để mình đếm giúp nha.'};
      case 'during':
        return {head: `Đang trong kỳ · ngày ${s.day}`, detail: `Kỳ sau khoảng ${viDay(s.next)}`};
      case 'before':
        return {head: s.daysLeft ? `Còn ${s.daysLeft} ngày` : 'Có thể là hôm nay', detail: `Khoảng ${viDay(s.next)} · chu kỳ ~${s.length} ngày`};
      case 'late':
        return {head: `Trễ ${s.lateBy} ngày`, detail: `Dự kiến ${viDay(s.next)} · chu kỳ ~${s.length} ngày`};
    }
  });
  /** The logging controls; open from the start while nothing is logged yet. */
  protected open = signal(false);
  protected expanded = computed(() => this.open() || this.state().kind === 'none');
  protected other = '';
  protected busy = signal(false);
  protected error = signal('');

  constructor() {
    this.api.cycle().subscribe({next: c => this.starts.set(c.starts), error: err => this.error.set(errorMessage(err))});
  }

  /** A tab left open overnight comes back on another day. */
  @HostListener('document:visibilitychange')
  protected refreshDay() {
    this.today.set(isoDay(todayInVietnam()));
  }

  protected logToday() {
    this.refreshDay();
    this.log(this.today());
  }

  protected logDaysAgo(n: number) {
    this.refreshDay();
    this.log(isoDay(addDays(parseDay(this.today()), -n)));
  }

  protected log(day: string) {
    this.save(this.api.addCycleStart(day), () => {
      this.other = '';
      this.open.set(false);
    });
  }

  protected async remove(day: string) {
    if (await this.confirm.ask({title: `Xoá ngày ${this.day(day)} khỏi lịch?`, action: 'Xoá ngày'})) {
      this.save(this.api.deleteCycleStart(day));
    }
  }

  protected day = (iso: string) => viDay(parseDay(iso), true);

  private save(call: Observable<Cycle>, done?: () => void) {
    this.busy.set(true);
    this.error.set('');
    call.subscribe({
      next: c => {
        this.starts.set(c.starts);
        this.busy.set(false);
        done?.();
      },
      error: err => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      }
    });
  }
}

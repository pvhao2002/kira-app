import { ChangeDetectionStrategy, Component, computed, DestroyRef, DOCUMENT, inject, signal, viewChild } from '@angular/core';
import { Api, SessionExpiredError } from './api';
import { CardSheet } from './card-sheet';
import { CardRow } from './card-row';
import { CardDto } from './models';

@Component({
  selector: 'app-card-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardRow, CardSheet],
  template: `
    <header>
      <div>
        <h1>Thẻ tín dụng</h1>
        @if (cards() !== null) {
          <p class="summary">{{ summary() }}</p>
        }
      </div>
      <button type="button" class="add" aria-label="Thêm thẻ" (click)="add()">+</button>
    </header>

    @if (expired()) {
      <div class="expired" role="alert">
        <span>Phiên đăng nhập hết hạn</span>
        <button type="button" class="primary" (click)="reload()">Đăng nhập lại</button>
      </div>
    } @else if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }

    @if (cards(); as list) {
      @if (list.length) {
        <ul>
          @for (card of list; track card.id) {
            <li><app-card-row [card]="card" (pay)="pay(card, $event)" (unpay)="unpay(card, $event)" (edit)="edit(card)" /></li>
          }
        </ul>
      } @else {
        <div class="empty">
          <p>Chưa có thẻ nào</p>
          <button type="button" class="primary" (click)="add()">Thêm thẻ đầu tiên</button>
        </div>
      }
    } @else if (!error() && !expired()) {
      <p class="loading">Đang tải…</p>
    }

    <app-card-sheet #sheet (saved)="load()" />
  `,
  styleUrl: './card-list.css',
})
export class CardList {
  private readonly api = inject(Api);
  protected readonly cards = signal<CardDto[] | null>(null);
  protected readonly error = signal('');
  protected readonly expired = signal(false);
  private readonly sheet = viewChild.required(CardSheet);

  protected readonly summary = computed(() => {
    const list = this.cards() ?? [];
    if (!list.length) return '0 thẻ';
    const late = list.filter((c) => c.current.state === 'OVERDUE' || c.overdue.length).length;
    const waiting = list.filter((c) => c.current.state === 'WAITING' && !c.overdue.length).length;
    const parts = [late && `${late} quá hạn`, waiting && `${waiting} chờ trả`].filter(Boolean);
    const status = parts.length ? parts.join(' · ') : 'Đã trả hết';
    return `${list.length} thẻ · ${status}`;
  });

  constructor() {
    void this.load();
    // An installed PWA is resumed, not reloaded: refresh so "còn N ngày" and overdue states match today.
    const doc = inject(DOCUMENT);
    const onVisible = () => {
      if (doc.visibilityState === 'visible') void this.load();
    };
    doc.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => doc.removeEventListener('visibilitychange', onVisible));
  }

  protected async load(): Promise<void> {
    await this.run(async () => this.cards.set(await this.api.list()));
  }

  protected add(): void {
    this.sheet().open(null);
  }

  protected edit(card: CardDto): void {
    this.sheet().open(card);
  }

  protected async pay(card: CardDto, month: string): Promise<void> {
    await this.run(() => this.api.markPaid(card.id, month));
    if (!this.error() && !this.expired()) await this.load();
  }

  protected async unpay(card: CardDto, month: string): Promise<void> {
    if (!confirm(`Bỏ đánh dấu đã trả cho ${card.bank} •••• ${card.last4}?`)) return;
    await this.run(() => this.api.unmarkPaid(card.id, month));
    if (!this.error() && !this.expired()) await this.load();
  }

  protected reload(): void {
    location.reload(); // a full navigation lets Cloudflare Access show its sign-in page
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
      this.error.set('');
    } catch (e) {
      if (e instanceof SessionExpiredError) this.expired.set(true);
      else this.error.set(e instanceof Error ? e.message : 'Có lỗi xảy ra');
    }
  }
}

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, DOCUMENT, inject, signal, viewChild } from '@angular/core';
import { exactBank, type Bank } from '../../../shared/bank-catalog';
import { Api, SessionExpiredError } from './api';
import { BankLogo } from './bank-logo';
import { CardSheet } from './card-sheet';
import { CardRow } from './card-row';
import { CardDto } from './models';

interface CardGroup {
  key: string;
  bank?: Bank;
  cards: CardDto[];
}

const isLate = (card: CardDto) => card.current.state === 'OVERDUE' || card.overdue.length > 0;

@Component({
  selector: 'app-card-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BankLogo, CardRow, CardSheet, NgTemplateOutlet],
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
          @for (group of groups(); track group.key) {
            <li>
              @if (group.cards.length === 1) {
                <ng-container [ngTemplateOutlet]="cardRow" [ngTemplateOutletContext]="{ $implicit: group.cards[0], logo: group.bank?.logoPath ?? null }" />
              } @else {
                @let open = expanded().has(group.key);
                @let late = overdueCount(group.cards);
                @let name = group.bank?.shortName ?? group.cards[0].bank;
                <button type="button" class="stack" [class.late]="late > 0"
                        [attr.aria-expanded]="open" [attr.aria-controls]="'cards-' + $index"
                        (click)="toggle(group.key)">
                  <app-bank-logo [name]="name" [path]="group.bank?.logoPath ?? null" />
                  <span class="stack-label">
                    <strong>{{ name }}</strong>
                    <span>{{ group.cards.length }} thẻ @if (late) { · <b>{{ late }} quá hạn</b> }</span>
                  </span>
                  <span class="chevron" aria-hidden="true"></span>
                </button>
                <ul class="stack-cards" [id]="'cards-' + $index" [hidden]="!open">
                  @if (open) {
                    @for (card of group.cards; track card.id) {
                      <li><ng-container [ngTemplateOutlet]="cardRow" [ngTemplateOutletContext]="{ $implicit: card, logo: group.bank?.logoPath ?? null }" /></li>
                    }
                  }
                </ul>
              }
            </li>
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

    <ng-template #cardRow let-card let-logo="logo">
      <app-card-row [card]="card" [logoPath]="logo" (pay)="pay(card, $event)" (unpay)="unpay(card, $event)" (edit)="edit(card)" />
    </ng-template>
    <app-card-sheet #sheet [banks]="banks()" (saved)="load()" (catalogRequested)="loadBanks()" />
  `,
  styleUrl: './card-list.css',
})
export class CardList {
  private readonly api = inject(Api);
  protected readonly cards = signal<CardDto[] | null>(null);
  protected readonly banks = signal<Bank[]>([]);
  protected readonly expanded = signal(new Set<string>());
  protected readonly groups = computed(() => {
    const banks = this.banks();
    const byCode = new Map(banks.map((bank) => [bank.code, bank]));
    const groups = new Map<string, CardGroup>();
    for (const card of this.cards() ?? []) {
      const bank = card.bankCode ? byCode.get(card.bankCode) : exactBank(banks, card.bank);
      const code = card.bankCode ?? bank?.code;
      const key = code ? `bank:${code}` : `card:${card.id}`;
      const group = groups.get(key);
      if (group) group.cards.push(card);
      else groups.set(key, { key, bank, cards: [card] });
    }
    return [...groups.values()];
  });
  protected readonly error = signal('');
  protected readonly expired = signal(false);
  private readonly sheet = viewChild.required(CardSheet);

  protected readonly summary = computed(() => {
    const list = this.cards() ?? [];
    if (!list.length) return '0 thẻ';
    const late = this.overdueCount(list);
    const waiting = list.filter((c) => c.current.state === 'WAITING' && !c.overdue.length).length;
    const parts = [late && `${late} quá hạn`, waiting && `${waiting} chờ trả`].filter(Boolean);
    const status = parts.length ? parts.join(' · ') : 'Đã trả hết';
    return `${list.length} thẻ · ${status}`;
  });

  constructor() {
    void this.load();
    void this.loadBanks();
    // An installed PWA is resumed, not reloaded: refresh so "còn N ngày" and overdue states match today.
    const doc = inject(DOCUMENT);
    const onVisible = () => {
      if (doc.visibilityState === 'visible') void this.load();
    };
    doc.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => doc.removeEventListener('visibilitychange', onVisible));
  }

  protected overdueCount(cards: CardDto[]): number {
    return cards.filter(isLate).length;
  }

  protected toggle(key: string): void {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  protected async loadBanks(): Promise<void> {
    try {
      this.banks.set(await this.api.banks());
    } catch {
      // Card state and manual bank entry are still usable when the catalog cannot be loaded.
    }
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

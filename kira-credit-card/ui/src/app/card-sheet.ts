import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { normalizeBank, type Bank } from '../../../shared/bank-catalog';
import { Api } from './api';
import { BankLogo } from './bank-logo';
import { CardDto, CardInput } from './models';

const isDay = (v: string) => /^\d{1,2}$/.test(v) && +v >= 1 && +v <= 31;

@Component({
  selector: 'app-card-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BankLogo],
  template: `
    <dialog #dialog (close)="editing.set(undefined)" (click)="onBackdrop($event)" aria-labelledby="sheet-title">
      <form method="dialog" (submit)="save($event)">
        <span class="grip" aria-hidden="true"></span>
        <h2 id="sheet-title">{{ editing() ? 'Sửa thẻ' : 'Thêm thẻ' }}</h2>

        <div class="bank-field">
          <label for="card-bank"><span>Ngân hàng</span></label>
          <input id="card-bank" name="bank" role="combobox" aria-autocomplete="list" aria-controls="bank-options"
                 [attr.aria-expanded]="showBanks()" [attr.aria-activedescendant]="activeBank() ? 'bank-option-' + activeIndex() : null"
                 autocomplete="off" required maxlength="60" placeholder="VD: Vietcombank"
                 [value]="bank()" (input)="typeBank($event)" (focus)="searching.set(true)" (blur)="closeBanks()"
                 (keydown)="bankKey($event)" />
          <ul id="bank-options" role="listbox" aria-label="Ngân hàng gợi ý" [hidden]="!showBanks()">
            @if (showBanks()) {
              @for (option of suggestions(); track option.code) {
                <li role="option" [id]="'bank-option-' + $index" [attr.aria-selected]="activeIndex() === $index"
                    (mousedown)="$event.preventDefault()" (click)="selectBank(option)">
                  <app-bank-logo [name]="option.shortName" [path]="option.logoPath" />
                  <span><strong>{{ option.shortName }}</strong><small>{{ option.name }}</small></span>
                </li>
              }
            }
          </ul>
        </div>

        <label>
          <span>Tên thẻ</span>
          <input #cardNameField name="cardName" autocomplete="off" placeholder="VD: Visa Platinum"
                 [value]="cardName()" (input)="cardName.set(value($event))" />
        </label>
        @if (!validCardName()) { <p class="error" role="alert">Tên thẻ tối đa 80 ký tự</p> }

        <label>
          <span>4 số cuối thẻ</span>
          <input name="last4" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autocomplete="off"
                 placeholder="1234" [value]="last4()" (input)="last4.set(value($event))" />
        </label>

        <div class="days">
          <label>
            <span>Ngày sao kê</span>
            <input name="statementDay" type="number" inputmode="numeric" min="1" max="31" required placeholder="1–31"
                   [value]="statementDay()" (input)="statementDay.set(value($event))" />
          </label>
          <label>
            <span>Ngày thanh toán</span>
            <input name="dueDay" type="number" inputmode="numeric" min="1" max="31" required placeholder="1–31"
                   [value]="dueDay()" (input)="dueDay.set(value($event))" />
          </label>
        </div>

        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

        <div class="actions">
          @if (editing()) {
            <button type="button" class="ghost danger" (click)="remove()" [disabled]="busy()">Xoá thẻ</button>
          }
          <span class="spacer"></span>
          <button type="button" class="ghost" (click)="close()">Huỷ</button>
          <button type="submit" class="primary" [disabled]="!valid() || busy()">Lưu</button>
        </div>
      </form>
    </dialog>
  `,
  styleUrl: './card-sheet.css',
})
export class CardSheet {
  private readonly api = inject(Api);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly saved = output<void>();

  readonly banks = input<Bank[]>([]);
  readonly catalogRequested = output<void>();
  private readonly cardNameField = viewChild.required<ElementRef<HTMLInputElement>>('cardNameField');
  /** undefined = closed, null = adding, a card = editing it. */
  protected readonly editing = signal<CardDto | null | undefined>(undefined);
  protected readonly bank = signal('');
  protected readonly bankCode = signal<string | null>(null);
  protected readonly cardName = signal('');
  protected readonly searching = signal(false);
  protected readonly activeIndex = signal(-1);
  protected readonly suggestions = computed(() => {
    const query = normalizeBank(this.bank());
    if (!query || this.bankCode()) return [];
    return this.banks().filter((bank) => bank.active)
      .map((bank) => {
        const keys = [bank.code, bank.bin, bank.shortName, bank.name].map(normalizeBank);
        const rank = keys[0] === query || keys[1] === query ? 0 : keys.some((key) => key.includes(query)) ? 1 : 2;
        return { bank, rank };
      })
      .filter(({ rank }) => rank < 2)
      .sort((a, b) => a.rank - b.rank || a.bank.shortName.localeCompare(b.bank.shortName, 'vi'))
      .map(({ bank }) => bank);
  });
  protected readonly showBanks = computed(() => this.searching() && this.suggestions().length > 0);
  protected readonly activeBank = computed(() => this.showBanks() ? this.suggestions()[this.activeIndex()] : undefined);
  protected readonly last4 = signal('');
  protected readonly statementDay = signal('');
  protected readonly dueDay = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected readonly validCardName = computed(() => [...this.cardName().trim()].length <= 80);
  protected readonly valid = computed(() =>
    this.bank().trim().length > 0 && this.validCardName() && /^\d{4}$/.test(this.last4()) &&
    isDay(this.statementDay()) && isDay(this.dueDay()));

  open(card: CardDto | null): void {
    this.editing.set(card);
    this.bank.set(card?.bank ?? '');
    this.bankCode.set(card?.bankCode ?? null);
    this.cardName.set(card?.cardName ?? '');
    this.closeBanks();
    this.catalogRequested.emit();
    this.last4.set(card?.last4 ?? '');
    this.statementDay.set(card ? String(card.statementDay) : '');
    this.dueDay.set(card ? String(card.dueDay) : '');
    this.error.set('');
    const d = this.dialog().nativeElement;
    if (!d.open) d.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected typeBank(event: Event): void {
    this.bank.set(this.value(event));
    this.bankCode.set(null);
    this.activeIndex.set(-1);
    this.searching.set(true);
  }

  protected closeBanks(): void {
    this.searching.set(false);
    this.activeIndex.set(-1);
  }

  protected selectBank(bank: Bank): void {
    this.bank.set(bank.shortName);
    this.bankCode.set(bank.code);
    this.closeBanks();
    this.cardNameField().nativeElement.focus();
  }

  protected bankKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.showBanks()) {
      event.preventDefault();
      this.closeBanks();
    } else if (event.key === 'Enter' && this.activeBank()) {
      event.preventDefault();
      this.selectBank(this.activeBank()!);
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && this.suggestions().length) {
      event.preventDefault();
      this.searching.set(true);
      const length = this.suggestions().length;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const index = this.activeIndex();
      this.activeIndex.set(index < 0 ? (step > 0 ? 0 : length - 1) : (index + step + length) % length);
      const id = 'bank-option-' + this.activeIndex();
      requestAnimationFrame(() => this.dialog().nativeElement.querySelector('#' + id)?.scrollIntoView({ block: 'nearest' }));
    }
  }

  protected onBackdrop(e: MouseEvent): void {
    if (e.target === this.dialog().nativeElement) this.close(); // a tap outside the sheet
  }

  protected async save(e: Event): Promise<void> {
    e.preventDefault();
    if (!this.valid() || this.busy()) return;
    const input: CardInput = {
      bank: this.bank().trim(), last4: this.last4(), statementDay: +this.statementDay(), dueDay: +this.dueDay(),
      bankCode: this.bankCode(), cardName: this.cardName().trim() || null,
    };
    const card = this.editing();
    await this.run(() => (card ? this.api.update(card.id, input) : this.api.create(input)));
  }

  protected async remove(): Promise<void> {
    const card = this.editing();
    if (!card || !confirm(`Xoá thẻ ${card.bank} •••• ${card.last4}?`)) return;
    await this.run(() => this.api.remove(card.id));
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
      this.saved.emit();
      this.close();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Có lỗi xảy ra');
    } finally {
      this.busy.set(false);
    }
  }
}

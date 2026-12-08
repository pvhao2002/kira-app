import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { Api } from './api';
import { COMMON_BANKS } from './format';
import { CardDto, CardInput } from './models';

const isDay = (v: string) => /^\d{1,2}$/.test(v) && +v >= 1 && +v <= 31;

@Component({
  selector: 'app-card-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog (close)="editing.set(undefined)" (click)="onBackdrop($event)" aria-labelledby="sheet-title">
      <form method="dialog" (submit)="save($event)">
        <span class="grip" aria-hidden="true"></span>
        <h2 id="sheet-title">{{ editing() ? 'Sửa thẻ' : 'Thêm thẻ' }}</h2>

        <label>
          <span>Ngân hàng</span>
          <input name="bank" list="banks" autocomplete="off" required maxlength="60" placeholder="VD: Vietcombank"
                 [value]="bank()" (input)="bank.set(value($event))" />
          <datalist id="banks">@for (b of banks; track b) { <option [value]="b"></option> }</datalist>
        </label>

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

  protected readonly banks = COMMON_BANKS;
  /** undefined = closed, null = adding, a card = editing it. */
  protected readonly editing = signal<CardDto | null | undefined>(undefined);
  protected readonly bank = signal('');
  protected readonly last4 = signal('');
  protected readonly statementDay = signal('');
  protected readonly dueDay = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected readonly valid = computed(() =>
    this.bank().trim().length > 0 && /^\d{4}$/.test(this.last4()) && isDay(this.statementDay()) && isDay(this.dueDay()));

  open(card: CardDto | null): void {
    this.editing.set(card);
    this.bank.set(card?.bank ?? '');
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

  protected onBackdrop(e: MouseEvent): void {
    if (e.target === this.dialog().nativeElement) this.close(); // a tap outside the sheet
  }

  protected async save(e: Event): Promise<void> {
    e.preventDefault();
    if (!this.valid()) return;
    const input: CardInput = {
      bank: this.bank().trim(), last4: this.last4(), statementDay: +this.statementDay(), dueDay: +this.dueDay(),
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

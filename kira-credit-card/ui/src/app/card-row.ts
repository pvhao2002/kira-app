import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { bankHue, ddmm, dueText, lateText, monthLabel, STATE_LABEL } from './format';
import { CardDto } from './models';

@Component({
  selector: 'app-card-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"state-" + card().current.state.toLowerCase()', '[style.--hue]': 'hue()' },
  template: `
    <button type="button" class="info" (click)="edit.emit()" [attr.aria-label]="'Sửa thẻ ' + card().bank + ' ' + card().last4">
      <span class="chip" aria-hidden="true">{{ initial() }}</span>
      <span class="ident">
        <span class="bank">{{ card().bank }}</span>
        <span class="last4">•••• {{ card().last4 }}</span>
      </span>
    </button>
    @if (card().current.state === 'PAID') {
      <button type="button" class="badge" (click)="unpay.emit(card().current.cycleMonth)"
              aria-label="Đã trả — bấm để bỏ đánh dấu">{{ label() }}</button>
    } @else {
      <span class="badge">{{ label() }}</span>
    }
    <p class="due">{{ due() }}</p>
    @if (card().current.state !== 'PAID') {
      <button type="button" class="pay" (click)="pay.emit(card().current.cycleMonth)">Đã trả ✓</button>
    }
    @for (old of card().overdue; track old.cycleMonth) {
      <div class="older">
        <span>Kỳ {{ month(old.cycleMonth) }} chưa trả · {{ late(old) }}</span>
        <button type="button" class="pay small" (click)="pay.emit(old.cycleMonth)">Đã trả ✓</button>
      </div>
    }
  `,
  styleUrl: './card-row.css',
})
export class CardRow {
  readonly card = input.required<CardDto>();
  readonly pay = output<string>();
  readonly unpay = output<string>();
  readonly edit = output<void>();

  protected readonly hue = computed(() => bankHue(this.card().bank));
  protected readonly initial = computed(() => this.card().bank.trim().charAt(0).toUpperCase());
  protected readonly label = computed(() => STATE_LABEL[this.card().current.state]);
  protected readonly due = computed(() => {
    const c = this.card();
    return c.current.state === 'PAID' ? `Sao kê tới ${ddmm(c.nextStatementDate)}` : dueText(c.current);
  });
  protected readonly month = monthLabel;
  protected readonly late = lateText;
}

import {ChangeDetectionStrategy, Component, input, output, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {formatVn, vnLocalToUtc} from '../../core/format';

/** Publish time typed in Vietnam time, sent to the API in UTC. */
@Component({
  selector: 'app-schedule-form',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="flex flex-col gap-2" (ngSubmit)="submit()" novalidate>
      <label class="label !mb-0" for="schedule-at">Hẹn giờ xuất bản (giờ Việt Nam)</label>
      <div class="flex gap-2">
        <input id="schedule-at" name="scheduledAt" class="input" type="datetime-local" [(ngModel)]="local"
               [attr.aria-invalid]="!!error()" aria-describedby="schedule-error" data-testid="schedule-at">
        <button type="submit" class="btn" [disabled]="busy()" data-testid="schedule-submit">{{ busy() ? 'Đang hẹn…' : 'Hẹn giờ' }}</button>
      </div>
      @if (error()) {
        <p id="schedule-error" class="field-error !mt-0" role="alert">{{ error() }}</p>
      }
    </form>
  `
})
export class ScheduleForm {
  /** Injected in tests; the clock that decides "in the future". */
  readonly now = input<Date | null>(null);
  readonly busy = input(false);
  readonly schedule = output<string>();

  protected readonly local = signal('');
  protected readonly error = signal('');

  protected submit(): void {
    const utc = vnLocalToUtc(this.local());
    const now = this.now() ?? new Date();
    this.error.set(!utc ? 'Vui lòng chọn ngày và giờ.'
      : Date.parse(utc) <= now.getTime() ? `Giờ hẹn phải ở tương lai (sau ${formatVn(now.toISOString())}).` : '');
    if (!this.error() && !this.busy()) this.schedule.emit(utc);
  }
}

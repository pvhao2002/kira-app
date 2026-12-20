import {ChangeDetectionStrategy, Component, computed, model} from '@angular/core';
import {PriceBand} from '../../core/api';
import {formatVn} from '../../core/format';

/** The form's view of a price band: text fields, both empty meaning "no band". */
export interface BandDraft {min: string; max: string; verifiedAt: string | null;}

export const emptyBand = (): BandDraft => ({min: '', max: '', verifiedAt: null});

export function bandDraft(b: PriceBand | null): BandDraft {
  return b ? {min: String(b.minVnd), max: String(b.maxVnd), verifiedAt: b.verifiedAt} : emptyBand();
}

const WHOLE_VND = /^\d{1,12}$/;

/** '' when the band can be saved (the API's PriceBand rules), otherwise what to fix. */
export function bandError(b: BandDraft): string {
  const min = b.min.trim();
  const max = b.max.trim();
  if (!min && !max) return '';
  if (!WHOLE_VND.test(min) || !WHOLE_VND.test(max)) return 'Nhập cả hai giá, là số nguyên đồng (không âm).';
  return Number(min) > Number(max) ? 'Giá thấp nhất phải nhỏ hơn hoặc bằng giá cao nhất.' : '';
}

export function bandToApi(b: BandDraft): PriceBand | null {
  return !b.min.trim() && !b.max.trim() ? null : {minVnd: Number(b.min), maxVnd: Number(b.max), verifiedAt: b.verifiedAt};
}

/** Manual price band of a variant (spec §5.2): min/max in whole VND and when it was last checked. */
@Component({
  selector: 'app-variant-band',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="flex flex-col gap-2 rounded-lg border border-line p-3">
      <legend class="px-1 text-sm font-semibold">Khoảng giá (nhập tay)</legend>
      <div class="grid gap-2 sm:grid-cols-2">
        <div>
          <label class="label" for="band-min">Giá thấp nhất (₫)</label>
          <input id="band-min" class="input num" inputmode="numeric" [value]="band().min" (input)="set('min', $event)"
                 [attr.aria-invalid]="!!error()" aria-describedby="band-error" data-testid="band-min">
        </div>
        <div>
          <label class="label" for="band-max">Giá cao nhất (₫)</label>
          <input id="band-max" class="input num" inputmode="numeric" [value]="band().max" (input)="set('max', $event)"
                 [attr.aria-invalid]="!!error()" aria-describedby="band-error" data-testid="band-max">
        </div>
      </div>
      @if (error()) { <p id="band-error" class="field-error" data-testid="band-error">{{ error() }}</p> }
      <div class="flex flex-wrap items-center gap-2">
        <p class="muted" data-testid="band-verified">Kiểm giá lúc: {{ verified() }}</p>
        <button type="button" class="btn btn-sm" (click)="markVerified()">Đánh dấu vừa kiểm giá</button>
      </div>
    </fieldset>`
})
export class VariantBand {
  readonly band = model<BandDraft>(emptyBand());
  protected readonly error = computed(() => bandError(this.band()));
  protected readonly verified = computed(() => formatVn(this.band().verifiedAt));

  protected set(field: 'min' | 'max', e: Event): void {
    const value = (e.target as HTMLInputElement).value;
    this.band.update(b => ({...b, [field]: value}));
  }

  protected markVerified(): void {
    this.band.update(b => ({...b, verifiedAt: new Date().toISOString()}));
  }
}

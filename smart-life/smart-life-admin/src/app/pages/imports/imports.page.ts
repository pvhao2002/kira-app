import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {ApiClient, apiErrorMessage, ImportPreview, ImportResult} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {ToastService} from '../../core/toast';

const ACTIONS: Record<string, string> = {CREATE: 'Tạo mới', UPDATE: 'Cập nhật', UNCHANGED: 'Không đổi'};

/** CSV of offers and affiliate links (Task 2.4): dry-run preview, then one commit of that exact batch. */
const ROW_ERRORS: Record<string, string> = {
  REQUIRED: 'Thiếu giá trị bắt buộc', TOO_LONG: 'Giá trị quá dài', COLUMN_COUNT: 'Sai số cột',
  INVALID_DATE: 'Ngày giờ sai định dạng (cần có múi giờ, ví dụ +07:00)', DATE_IN_FUTURE: 'Ngày kiểm giá ở tương lai',
  EXPIRES_IN_PAST: 'Ngày hết hạn đã qua', INVALID_PRICE: 'Giá không hợp lệ', INVALID_STOCK: 'Tồn kho không hợp lệ',
  DUPLICATE_REF: 'Mã offer bị lặp trong file', PRODUCT_NOT_FOUND: 'Không tìm thấy sản phẩm',
  VARIANT_NOT_FOUND: 'Không tìm thấy biến thể', CAMPAIGN_NOT_FOUND: 'Không tìm thấy chiến dịch',
  OFFER_VARIANT_CHANGED: 'Offer đã thuộc biến thể khác', LINK_NOT_HTTPS: 'Link phải dùng https://',
  LINK_URL_INVALID: 'Link không hợp lệ', LINK_HOST_NOT_ALLOWED: 'Tên miền link không được phép',
  LINK_REVOKED: 'Link này đã bị thu hồi'
};

@Component({
  selector: 'app-imports-page',
  templateUrl: './imports.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportsPage {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthStore);
  /** Previewing is open to editors; committing needs a reviewer (API). */
  protected readonly canCommit = computed(() => this.auth.can('REVIEWER'));

  protected readonly file = signal<File | null>(null);
  protected readonly preview = signal<ImportPreview | null>(null);
  protected readonly result = signal<ImportResult | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly actionLabel = (a: string) => ACTIONS[a] ?? a;
  protected readonly errorLabel = (c: string) => ROW_ERRORS[c] ?? c;
  protected readonly counts = computed(() => {
    const c: Record<string, number> = {};
    for (const d of this.preview()?.diff ?? []) c[d.action] = (c[d.action] ?? 0) + 1;
    return Object.entries(c).map(([action, n]) => `${this.actionLabel(action)}: ${n}`).join(' · ');
  });

  protected choose(e: Event): void {
    this.file.set((e.target as HTMLInputElement).files?.[0] ?? null);
    this.preview.set(null);
    this.result.set(null);
    this.error.set('');
  }

  protected runPreview(): void {
    const file = this.file();
    this.error.set(file ? '' : 'Vui lòng chọn file CSV.');
    if (!file || this.busy()) return;
    const form = new FormData();
    form.append('file', file);
    this.busy.set(true);
    this.api.write<ImportPreview>('POST', '/admin/imports/preview', form).subscribe({
      next: p => {
        this.busy.set(false);
        if (this.file() === file) this.preview.set(p); // another file was chosen meanwhile: never commit this batch for it
      },
      error: err => {
        this.busy.set(false);
        if (this.file() === file) this.error.set(apiErrorMessage(err));
      }
    });
  }

  protected commit(): void {
    const p = this.preview();
    if (!p || p.errors.length || this.busy()) return;
    this.busy.set(true);
    // One key per click: a retried commit is answered with the first result, never applied twice.
    this.api.write<ImportResult>('POST', `/admin/imports/${p.batchId}/commit`, {}, {key: this.api.newKey()}).subscribe({
      next: r => {
        this.busy.set(false);
        this.result.set(r);
        this.preview.set(null);
        this.toast.show('Đã nhập dữ liệu.', 'success');
      },
      error: err => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err));
      }
    });
  }
}

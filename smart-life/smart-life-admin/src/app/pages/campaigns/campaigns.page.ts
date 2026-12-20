import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {ApiClient, apiError, apiErrorMessage, Campaign, CampaignWrite, fieldErrors} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {formatVn, utcToVnLocal, vnLocalToUtc} from '../../core/format';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';

const CODE = /^[A-Z0-9_-]+$/;

/** Affiliate campaigns (Task 2.3): links and CSV rows name one by code; DEFAULT keeps its code. */
@Component({
  selector: 'app-campaigns-page',
  imports: [FormsModule, ConflictDialog, StateBox, StatusBadge],
  templateUrl: './campaigns.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CampaignsPage {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthStore);
  protected readonly canEdit = computed(() => this.auth.can('REVIEWER'));
  protected readonly formatVn = formatVn;

  protected readonly res = rxResource({stream: () => this.api.get<Campaign[]>('/admin/campaigns')});
  protected readonly rows = computed(() => valueOr(this.res, []));

  protected readonly editing = signal<Campaign | null>(null);
  protected readonly code = signal('');
  protected readonly provider = signal('shopee');
  protected readonly externalRef = signal('');
  protected readonly startsAt = signal('');
  protected readonly endsAt = signal('');
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverFields = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly conflict = signal<unknown>(null);
  protected readonly toggling = signal<number | null>(null);

  protected readonly errors = computed(() => {
    const s = this.serverFields();
    const start = vnLocalToUtc(this.startsAt());
    const end = vnLocalToUtc(this.endsAt());
    return {
      code: !CODE.test(this.code().trim()) ? 'Mã gồm chữ in hoa không dấu, số, "_" hoặc "-"' : s['code'] ?? '',
      provider: !this.provider().trim() ? 'Vui lòng nhập nhà cung cấp' : s['provider'] ?? '',
      startsAt: !start ? 'Vui lòng chọn thời điểm bắt đầu' : s['startsAt'] ?? '',
      endsAt: end && start && end <= start ? 'Thời điểm kết thúc phải sau thời điểm bắt đầu' : s['endsAt'] ?? s['periodValid'] ?? ''
    };
  });

  protected edit(c: Campaign | null): void {
    this.submitted.set(false);
    this.serverFields.set({});
    this.formError.set('');
    if (!c) return this.fill(null);
    this.api.get<Campaign>(`/admin/campaigns/${c.id}`).subscribe({
      next: fresh => this.fill(fresh),
      error: e => this.toast.show(apiErrorMessage(e), 'error')
    });
  }

  private fill(c: Campaign | null): void {
    this.editing.set(c);
    this.code.set(c?.code ?? '');
    this.provider.set(c?.provider ?? 'shopee');
    this.externalRef.set(c?.externalRef ?? '');
    this.startsAt.set(utcToVnLocal(c?.startsAt));
    this.endsAt.set(utcToVnLocal(c?.endsAt));
  }

  protected save(): void {
    this.submitted.set(true);
    this.serverFields.set({});
    this.formError.set('');
    if (Object.values(this.errors()).some(Boolean) || this.saving()) return;
    const body: CampaignWrite = {
      code: this.code().trim(), provider: this.provider().trim(), externalRef: this.externalRef().trim() || null,
      startsAt: vnLocalToUtc(this.startsAt()), endsAt: vnLocalToUtc(this.endsAt()) || null
    };
    const editing = this.editing();
    const path = `/admin/campaigns/${editing?.id}`;
    this.saving.set(true);
    (editing ? this.api.write<Campaign>('PATCH', path, body, {etagOf: path}) : this.api.write<Campaign>('POST', '/admin/campaigns', body)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.show(editing ? 'Đã lưu chiến dịch.' : 'Đã tạo chiến dịch.', 'success');
        this.fill(null);
        this.submitted.set(false);
        this.res.reload();
      },
      error: err => {
        this.saving.set(false);
        if (apiError(err)?.current) this.conflict.set(err);
        else {
          this.serverFields.set(fieldErrors(err));
          this.formError.set(apiErrorMessage(err));
        }
      }
    });
  }

  protected overwrite(version: number): void {
    this.conflict.set(null);
    this.api.acceptVersion(`/admin/campaigns/${this.editing()?.id}`, version);
    this.save();
  }

  protected reloadFromServer(): void {
    this.conflict.set(null);
    this.edit(this.editing());
    this.res.reload();
  }

  protected toggle(c: Campaign): void {
    const path = `/admin/campaigns/${c.id}`;
    this.toggling.set(c.id);
    this.api.write('POST', `${path}/${c.enabled ? 'deactivate' : 'activate'}`, {}, {version: c.version}).subscribe({
      next: () => {
        this.toggling.set(null);
        this.toast.show(c.enabled ? 'Đã tắt chiến dịch.' : 'Đã bật chiến dịch.', 'success');
        this.res.reload();
      },
      error: err => {
        this.toggling.set(null);
        this.toast.show(apiError(err)?.status === 412 ? 'Chiến dịch vừa được người khác sửa. Đã tải lại danh sách.' : apiErrorMessage(err), 'error');
        this.res.reload();
      }
    });
  }
}

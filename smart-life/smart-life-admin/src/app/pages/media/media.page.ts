import {ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {ApiClient, apiError, apiErrorMessage, fieldErrors, MediaAsset, MediaStatus, Page} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {formatVn, utcToVnLocal, vnLocalToUtc} from '../../core/format';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {PageNav} from '../../shared/page-nav';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';
import {MediaUploader} from './upload';

const SIZE = 20;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 15 * 1024 * 1024;

/**
 * '' when the usage rights are fine, otherwise a short Vietnamese warning shown next to the asset.
 * `rightsExpireAt` is UTC ISO or null (no end date); `now` is passed in so the rule is easy to test.
 */
export function rightsWarning(asset: Pick<MediaAsset, 'rights' | 'rightsExpireAt' | 'status'>, now: Date): string {
  if (asset.status === 'REVOKED' || asset.status === 'DELETED') return ''; // already off every page
  if (!asset.rights?.trim()) return 'Chưa ghi nguồn và quyền sử dụng';
  if (!asset.rightsExpireAt) return '';
  const left = Date.parse(asset.rightsExpireAt) - now.getTime();
  if (left <= 0) return 'Quyền sử dụng đã hết hạn: thay hoặc thu hồi ảnh';
  const days = Math.ceil(left / DAY_MS);
  return days <= EXPIRY_WARN_DAYS ? `Quyền sử dụng hết hạn sau ${days} ngày` : '';
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Enough time for an editor to find and swap a replacement image. */
const EXPIRY_WARN_DAYS = 30;

@Component({
  selector: 'app-media-page',
  imports: [FormsModule, ConflictDialog, PageNav, StateBox, StatusBadge],
  templateUrl: './media.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MediaPage {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly uploader = inject(MediaUploader);
  private readonly auth = inject(AuthStore);
  protected readonly isAdmin = computed(() => this.auth.can('ADMIN'));
  protected readonly formatVn = formatVn;
  protected readonly warning = (a: MediaAsset) => rightsWarning(a, new Date());

  protected readonly status = signal<MediaStatus | ''>('');
  protected readonly page = linkedSignal({source: this.status, computation: () => 0});
  protected readonly res = rxResource({
    params: () => ({status: this.status(), page: this.page(), size: SIZE}),
    stream: ({params}) => this.api.get<Page<MediaAsset>>('/admin/media', params)
  });
  protected readonly rows = computed(() => valueOr(this.res, null)?.items ?? []);
  protected readonly hasNext = computed(() => this.rows().length === SIZE);

  // upload
  protected readonly file = signal<File | null>(null);
  protected readonly alt = signal('');
  protected readonly rights = signal('');
  protected readonly rightsExpireAt = signal('');
  protected readonly submitted = signal(false);
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal('');
  protected readonly lastUploaded = signal<MediaAsset | null>(null);
  protected readonly errors = computed(() => {
    const f = this.file();
    return {
      file: !f ? 'Vui lòng chọn ảnh' : !TYPES.includes(f.type) ? 'Chỉ nhận ảnh JPEG, PNG hoặc WebP'
        : f.size > MAX_BYTES ? 'Ảnh tối đa 15 MB' : '',
      rights: !this.rights().trim() ? 'Ghi rõ nguồn và quyền sử dụng ảnh' : ''
    };
  });

  protected choose(e: Event): void {
    this.file.set((e.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected upload(form: HTMLFormElement): void {
    this.submitted.set(true);
    this.uploadError.set('');
    const e = this.errors();
    const file = this.file();
    if (e.file || e.rights || !file || this.uploading()) return;
    this.uploading.set(true);
    this.uploader.upload(file, {alt: this.alt().trim(), rights: this.rights().trim(), rightsExpireAt: vnLocalToUtc(this.rightsExpireAt()) || null})
      .subscribe({
        next: a => {
          this.uploading.set(false);
          this.lastUploaded.set(a);
          this.toast.show(`Đã tải ảnh lên (mã ${a.id}).`, 'success');
          form.reset();
          this.file.set(null);
          this.alt.set('');
          this.rights.set('');
          this.rightsExpireAt.set('');
          this.submitted.set(false);
          this.res.reload();
        },
        error: err => {
          this.uploading.set(false);
          this.uploadError.set(fieldErrors(err)['sizeBytes'] ?? apiErrorMessage(err));
          this.res.reload(); // a half-finished upload is listed as PENDING
        }
      });
  }

  // edit metadata / delete / revoke
  protected readonly editing = signal<MediaAsset | null>(null);
  protected readonly eAlt = signal('');
  protected readonly eRights = signal('');
  protected readonly eExpire = signal('');
  protected readonly revokeReason = signal('');
  protected readonly busy = signal(false);
  protected readonly editError = signal('');
  protected readonly conflict = signal<unknown>(null);
  protected readonly confirmDelete = signal(false);
  private retry: (() => void) | null = null;

  protected edit(a: MediaAsset | null): void {
    this.editError.set('');
    this.revokeReason.set('');
    this.confirmDelete.set(false);
    if (!a) return this.editing.set(null);
    this.api.get<MediaAsset>(`/admin/media/${a.id}`).subscribe({
      next: fresh => {
        this.editing.set(fresh);
        this.eAlt.set(fresh.alt ?? '');
        this.eRights.set(fresh.rights ?? '');
        this.eExpire.set(utcToVnLocal(fresh.rightsExpireAt));
      },
      error: e => this.toast.show(apiErrorMessage(e), 'error')
    });
  }

  private run(method: 'PATCH' | 'POST' | 'DELETE', suffix: string, body: unknown, done: string): void {
    const a = this.editing();
    if (!a || this.busy()) return;
    const path = `/admin/media/${a.id}`;
    this.busy.set(true);
    this.editError.set('');
    this.api.write(method, path + suffix, body, {etagOf: path}).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(done, 'success');
        this.editing.set(null);
        this.res.reload();
      },
      error: err => {
        this.busy.set(false);
        if (apiError(err)?.current) {
          this.retry = () => this.run(method, suffix, body, done);
          this.conflict.set(err);
        } else this.editError.set(apiErrorMessage(err));
      }
    });
  }

  protected overwrite(version: number): void {
    this.conflict.set(null);
    this.api.acceptVersion(`/admin/media/${this.editing()?.id}`, version);
    this.retry?.();
  }

  protected reloadFromServer(): void {
    this.conflict.set(null);
    this.edit(this.editing());
    this.res.reload();
  }

  protected saveMeta(): void {
    this.run('PATCH', '', {alt: this.eAlt().trim() || null, rights: this.eRights().trim() || null,
      rightsExpireAt: vnLocalToUtc(this.eExpire()) || null}, 'Đã lưu thông tin ảnh.');
  }

  protected remove(): void {
    this.run('DELETE', '', null, 'Đã xóa ảnh.');
  }

  protected revoke(): void {
    if (!this.revokeReason().trim()) return this.editError.set('Vui lòng ghi lý do thu hồi.');
    this.run('POST', '/revoke', {reason: this.revokeReason().trim()}, 'Đã thu hồi ảnh.');
  }

  protected size(a: MediaAsset): string {
    if (a.sizeBytes == null) return '—';
    return a.sizeBytes < 1024 * 1024 ? `${Math.ceil(a.sizeBytes / 1024)} KB` : `${(a.sizeBytes / 1024 / 1024).toFixed(1)} MB`;
  }
}

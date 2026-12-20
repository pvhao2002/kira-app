import {ChangeDetectionStrategy, Component, computed, input} from '@angular/core';

type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

/** Vietnamese label + tone for every state the Back Office shows. Unknown values are shown as-is in neutral. */
const STATUSES: Record<string, [string, Tone]> = {
  // article
  PUBLISHED: ['Đã xuất bản', 'ok'],
  UNPUBLISHED: ['Đã gỡ', 'warn'],
  ARCHIVED: ['Lưu trữ', 'neutral'],
  // revision
  DRAFT: ['Bản nháp', 'neutral'],
  IN_REVIEW: ['Chờ duyệt', 'info'],
  APPROVED: ['Đã duyệt', 'ok'],
  SCHEDULED: ['Đã hẹn giờ', 'info'],
  // category / collection
  ENABLED: ['Đang bật', 'ok'],
  DISABLED: ['Đang tắt', 'neutral'],
  PUBLIC: ['Công khai', 'ok'],
  HIDDEN: ['Ẩn', 'neutral'],
  // offer / link / synonym / shop
  ACTIVE: ['Đang bật', 'ok'],
  INACTIVE: ['Đang tắt', 'neutral'],
  REVOKED: ['Đã thu hồi', 'danger'],
  REPLACED: ['Đã thay', 'neutral'],
  BLOCKED: ['Bị chặn', 'danger'],
  // media
  PENDING: ['Đang xử lý', 'info'],
  READY: ['Sẵn sàng', 'ok'],
  DELETED: ['Đã xóa', 'neutral']
};

const TONES: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-canvas text-muted'
};

export function statusLabel(status: string | null | undefined): string {
  return status ? STATUSES[status]?.[0] ?? status : '—';
}

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" [class]="tone()">{{ label() }}</span>`
})
export class StatusBadge {
  readonly status = input.required<string | null>();
  protected readonly label = computed(() => statusLabel(this.status()));
  protected readonly tone = computed(() => TONES[STATUSES[this.status() ?? '']?.[1] ?? 'neutral']);
}

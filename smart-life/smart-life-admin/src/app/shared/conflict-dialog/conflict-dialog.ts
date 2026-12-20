import {afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, input, output, viewChild} from '@angular/core';
import {apiError} from '../../core/api';
import {formatVn} from '../../core/format';

interface Current {
  version: number; updatedAt?: string; title?: string; name?: string;
  revision?: {title?: string; updatedAt?: string};
}

/**
 * Shown for a 412 on a versioned write: the server's copy (`current` in the error body) against the user's edit.
 * Any other error leaves it closed.
 */
@Component({
  selector: 'app-conflict-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-white p-0 text-ink backdrop:bg-ink/40"
            aria-labelledby="conflict-title" (cancel)="$event.preventDefault()" data-testid="conflict-dialog">
      @if (current(); as c) {
        <div class="flex flex-col gap-3 p-5">
          <h2 id="conflict-title">{{ subject() }} đã được người khác sửa</h2>
          <p class="text-[13px]">Trong lúc bạn sửa, trên máy chủ đã có bản mới hơn. Hãy chọn giữ bản nào.</p>
          <dl class="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-lg bg-canvas p-3 text-[13px] [&_dt]:text-muted">
            <dt>Phiên bản trên máy chủ</dt><dd data-testid="conflict-version">{{ c.version }}</dd>
            @if (title(); as t) {
              <dt>Tiêu đề</dt><dd class="break-words">{{ t }}</dd>
            }
            @if (updatedAt(); as at) {
              <dt>Sửa lúc</dt><dd>{{ at }}</dd>
            }
          </dl>
          <div class="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" class="btn" autofocus (click)="reload.emit()" data-testid="conflict-reload">Tải bản trên máy chủ</button>
            <button type="button" class="btn btn-primary" (click)="overwrite.emit(c.version)" data-testid="conflict-overwrite">Ghi đè bằng bản của tôi</button>
          </div>
        </div>
      }
    </dialog>
  `
})
export class ConflictDialog {
  /** The failed write's error; the dialog opens only for a 412 that carries the server's copy. */
  readonly error = input<unknown>(null);
  /** What was edited, as the title's subject: "Bài", "Danh mục", "Bộ sưu tập". */
  readonly subject = input('Bài');
  /** Discard the edit and load the server's copy. */
  readonly reload = output<void>();
  /** Keep the edit: retry against this server version. */
  readonly overwrite = output<number>();

  protected readonly current = computed(() => {
    const body = apiError(this.error());
    return body?.status === 412 && body.current ? body.current as Current : null;
  });
  protected readonly title = computed(() => this.current()?.revision?.title ?? this.current()?.title ?? this.current()?.name ?? '');
  protected readonly updatedAt = computed(() => {
    const at = this.current()?.revision?.updatedAt ?? this.current()?.updatedAt;
    return at ? formatVn(at) : '';
  });
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    // After render: the buttons inside @if exist by then, so autofocus lands on the safe choice.
    afterRenderEffect(() => {
      const d = this.dialog().nativeElement;
      if (this.current() && !d.open) if (d.showModal) d.showModal(); else d.setAttribute('open', '');
      else if (!this.current() && d.open) { if (d.close) d.close(); else d.removeAttribute('open'); }
    });
  }
}

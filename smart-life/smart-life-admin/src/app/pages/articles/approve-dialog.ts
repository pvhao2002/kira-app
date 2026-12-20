import {ChangeDetectionStrategy, Component, computed, effect, ElementRef, input, output, signal, viewChild} from '@angular/core';

/** Spec §4.3, in the order the reviewer reads the article. Codes are the API's (`ArticleWorkflow.CHECKLIST`). */
export const CHECKLIST = [
  {code: 'INTENT_SOURCES', label: 'Ý định tìm kiếm rõ, có kết luận và tiêu chí chọn. Đã kiểm tra bài trùng, nguồn, thông số, đơn vị và giới hạn thực tế.'},
  {code: 'EXPERIENCE_RIGHTS', label: 'Phân biệt đã trải nghiệm với tổng hợp tài liệu. Ghi người chịu trách nhiệm, ngày cập nhật thực, quyền ảnh và video.'},
  {code: 'SEO_PRICE', label: 'Đã kiểm tra tiêu đề, mô tả, slug, alt, canonical, liên kết nội bộ, giá và biến thể. Không nhúng cứng giá động vào thân bài.'},
  {code: 'DISCLOSURE_LINK', label: 'Công khai quan hệ affiliate trước liên kết thương mại đầu tiên. Thử link thật trên mobile, không tự chuyển hướng.'},
  {code: 'USEFUL_WITHOUT_CTA', label: 'Trang vẫn hữu ích nếu ẩn toàn bộ CTA. Bài có rủi ro sức khỏe người hoặc thú cưng cần nguồn chuyên môn phù hợp.'}
] as const;

/** The reviewer ticks every item before Approve is enabled; the API refuses an incomplete list too. */
@Component({
  selector: 'app-approve-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-line bg-white p-0 text-ink backdrop:bg-ink/40"
            aria-labelledby="approve-title" (close)="closed.emit()" data-testid="approve-dialog">
      <form class="flex flex-col gap-3 p-5" (submit)="$event.preventDefault(); submit()">
        <h2 id="approve-title">Duyệt bài</h2>
        <p class="muted">Tick đủ năm mục kiểm tra để duyệt. Danh sách được lưu cùng phiên bản này.</p>
        <fieldset class="flex flex-col gap-2">
          <legend class="sr-only">Checklist duyệt bài</legend>
          @for (item of items; track item.code) {
            <label class="flex items-start gap-2.5 rounded-lg border border-line p-2.5 text-[13px] leading-snug" [class.!border-brand]="ticked().has(item.code)">
              <input type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 accent-brand" [checked]="ticked().has(item.code)" (change)="toggle(item.code)"
                     [attr.data-testid]="'check-' + item.code">
              <span>{{ item.label }}</span>
            </label>
          }
        </fieldset>
        <p class="muted" aria-live="polite">Đã tick {{ ticked().size }}/{{ items.length }}</p>
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" class="btn" (click)="dialog.close()">Hủy</button>
          <button type="submit" class="btn btn-primary" [disabled]="!complete() || busy()" data-testid="approve-confirm">{{ busy() ? 'Đang duyệt…' : 'Duyệt bài' }}</button>
        </div>
      </form>
    </dialog>
  `
})
export class ApproveDialog {
  readonly open = input(false);
  readonly busy = input(false);
  readonly approve = output<string[]>();
  readonly closed = output<void>();

  protected readonly items = CHECKLIST;
  protected readonly ticked = signal<ReadonlySet<string>>(new Set());
  protected readonly complete = computed(() => this.ticked().size === CHECKLIST.length);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const d = this.dialog().nativeElement;
      if (this.open() && !d.open) {
        this.ticked.set(new Set()); // every approval is ticked afresh
        if (d.showModal) d.showModal(); else d.setAttribute('open', '');
      } else if (!this.open() && d.open) {
        { if (d.close) d.close(); else d.removeAttribute('open'); }
      }
    });
  }

  protected toggle(code: string): void {
    const next = new Set(this.ticked());
    if (!next.delete(code)) next.add(code);
    this.ticked.set(next);
  }

  protected submit(): void {
    if (this.complete() && !this.busy()) this.approve.emit(CHECKLIST.map(i => i.code).filter(c => this.ticked().has(c)));
  }
}

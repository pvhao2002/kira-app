import {ChangeDetectionStrategy, Component, input, output} from '@angular/core';

/**
 * Prev/next for the API's `{items, page, size}` lists, which carry no total.
 * ponytail: "Sau" is offered while a page comes back full; show a count when the API returns one.
 */
@Component({
  selector: 'app-page-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (page() > 0 || full()) {
      <nav class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5" aria-label="Phân trang">
        <p class="muted">Trang {{ page() + 1 }}</p>
        <div class="flex gap-2">
          <button type="button" class="btn btn-sm" [disabled]="page() <= 0" (click)="pageChange.emit(page() - 1)" data-testid="pager-prev">Trước</button>
          <button type="button" class="btn btn-sm" [disabled]="!full()" (click)="pageChange.emit(page() + 1)" data-testid="pager-next">Sau</button>
        </div>
      </nav>
    }
  `
})
export class PageNav {
  /** 0-based. */
  readonly page = input.required<number>();
  /** The page came back with `size` rows: there may be another. */
  readonly full = input.required<boolean>();
  readonly pageChange = output<number>();
}

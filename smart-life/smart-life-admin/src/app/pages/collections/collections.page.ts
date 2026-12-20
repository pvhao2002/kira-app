import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {ApiClient, apiError, apiErrorMessage, Collection, CollectionItem, CollectionWrite, fieldErrors, Page} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {PageNav} from '../../shared/page-nav';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';

const SIZE = 20;
const MAX_ITEMS = 100;

interface ItemDraft {productId: string; variantId: string; reason: string; rank: string;}

@Component({
  selector: 'app-collections-page',
  imports: [FormsModule, ConflictDialog, PageNav, StateBox, StatusBadge],
  templateUrl: './collections.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionsPage {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthStore);
  /** Collection writes need REVIEWER+ (spec P0). */
  protected readonly canEdit = computed(() => this.auth.can('REVIEWER'));

  protected readonly page = signal(0);
  protected readonly res = rxResource({
    params: () => ({page: this.page(), size: SIZE}),
    stream: ({params}) => this.api.get<Page<Collection>>('/admin/collections', params)
  });
  protected readonly rows = computed(() => valueOr(this.res, null)?.items ?? []);
  protected readonly full = computed(() => this.rows().length === SIZE);

  protected readonly open = signal(false);
  protected readonly editing = signal<Collection | null>(null);
  protected readonly title = signal('');
  protected readonly slug = signal('');
  protected readonly intro = signal('');
  protected readonly state = signal<'PUBLIC' | 'HIDDEN'>('HIDDEN');
  protected readonly items = signal<ItemDraft[]>([]);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverFields = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly conflict = signal<unknown>(null);
  protected readonly maxItems = MAX_ITEMS;

  private readonly path = computed(() => `/admin/collections/${this.editing()?.id}`);

  /** Per-row errors, the API's keys (`items[2].reason`) so a 422 lands on the same input. */
  protected readonly errors = computed(() => {
    const server = this.serverFields();
    const out: Record<string, string> = {...server};
    if (!this.title().trim()) out['title'] = 'Vui lòng nhập tên bộ sưu tập';
    const ranks = new Map<number, number>();
    this.items().forEach((it, i) => {
      if (!(Number(it.productId) > 0)) out[`items[${i}].productId`] = 'Nhập mã sản phẩm';
      if (!it.reason.trim()) out[`items[${i}].reason`] = 'Ghi lý do chọn sản phẩm này';
      const rank = Number(it.rank);
      if (!Number.isInteger(rank) || rank < 1 || rank > 1000) out[`items[${i}].rank`] = 'Thứ hạng từ 1 đến 1000';
      else if (ranks.has(rank)) out[`items[${i}].rank`] = `Trùng thứ hạng với dòng ${ranks.get(rank)! + 1}`;
      else ranks.set(rank, i);
    });
    return out;
  });

  protected edit(c: Collection | null): void {
    this.submitted.set(false);
    this.serverFields.set({});
    this.formError.set('');
    if (!c) return this.fill(null);
    this.api.get<Collection>(`/admin/collections/${c.id}`).subscribe({
      next: fresh => this.fill(fresh),
      error: e => this.toast.show(apiErrorMessage(e), 'error')
    });
  }

  private fill(c: Collection | null): void {
    this.open.set(true);
    this.editing.set(c);
    this.title.set(c?.title ?? '');
    this.slug.set(c?.slug ?? '');
    this.intro.set(c?.intro ?? '');
    this.state.set(c?.state ?? 'HIDDEN');
    this.items.set((c?.items ?? []).map(it => ({
      productId: String(it.productId), variantId: it.variantId ? String(it.variantId) : '', reason: it.reason, rank: String(it.rank)
    })));
  }

  protected close(): void {
    this.open.set(false);
    this.editing.set(null);
  }

  protected addItem(): void {
    const next = Math.max(0, ...this.items().map(i => Number(i.rank) || 0)) + 1;
    this.items.update(xs => [...xs, {productId: '', variantId: '', reason: '', rank: String(next)}]);
  }

  protected setItem(i: number, changes: Partial<ItemDraft>): void {
    this.items.update(xs => xs.map((x, j) => j === i ? {...x, ...changes} : x));
    this.serverFields.set({});
  }

  protected removeItem(i: number): void {
    this.items.update(xs => xs.filter((_, j) => j !== i));
    this.serverFields.set({});
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected save(): void {
    this.submitted.set(true);
    this.serverFields.set({});
    this.formError.set('');
    if (Object.keys(this.errors()).length || this.saving()) return;

    const body: CollectionWrite = {
      slug: this.slug().trim() || null, title: this.title().trim(), intro: this.intro().trim() || null, state: this.state(),
      items: this.items().map<CollectionItem>(it => ({
        productId: Number(it.productId), variantId: it.variantId ? Number(it.variantId) : null, reason: it.reason.trim(), rank: Number(it.rank)
      }))
    };
    const editing = this.editing();
    this.saving.set(true);
    (editing ? this.api.write<Collection>('PATCH', this.path(), body, {etagOf: this.path()}) : this.api.write<Collection>('POST', '/admin/collections', body)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.show(editing ? 'Đã cập nhật bộ sưu tập.' : 'Đã tạo bộ sưu tập.', 'success');
        this.close();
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
    this.api.acceptVersion(this.path(), version);
    this.save();
  }

  protected reloadFromServer(): void {
    this.conflict.set(null);
    this.edit(this.editing());
  }
}

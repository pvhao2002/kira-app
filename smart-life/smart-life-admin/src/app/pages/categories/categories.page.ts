import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {ApiClient, apiError, apiErrorMessage, Category, CategoryWrite, fieldErrors} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

@Component({
  selector: 'app-categories-page',
  imports: [FormsModule, ConflictDialog, StateBox, StatusBadge],
  templateUrl: './categories.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CategoriesPage {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthStore);
  /** Catalog writes need REVIEWER+ (spec P0); editors see the tree read-only. */
  protected readonly canEdit = computed(() => this.auth.can('REVIEWER'));

  protected readonly res = rxResource({stream: () => this.api.get<Category[]>('/admin/categories')});
  /** Depth-first, children under their parent, each with its depth for the indent. */
  protected readonly tree = computed(() => {
    const all = valueOr(this.res, []);
    const out: {c: Category; depth: number}[] = [];
    const walk = (parentId: number | null, depth: number) => {
      for (const c of all.filter(x => x.parentId === parentId)) {
        out.push({c, depth});
        walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  });

  protected readonly editing = signal<Category | null>(null);
  protected readonly parentId = signal('');
  protected readonly slug = signal('');
  protected readonly name = signal('');
  protected readonly intro = signal('');
  protected readonly sortOrder = signal('0');
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverFields = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly conflict = signal<unknown>(null);
  protected readonly toggling = signal<number | null>(null);

  protected readonly errors = computed(() => {
    const server = this.serverFields();
    return {
      name: !this.name().trim() ? 'Vui lòng nhập tên danh mục' : server['name'] ?? '',
      slug: !SLUG.test(this.slug().trim()) ? 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang' : server['slug'] ?? ''
    };
  });

  /** Opens the form; an existing category is read again so If-Match carries its current version. */
  protected edit(c: Category | null): void {
    this.submitted.set(false);
    this.serverFields.set({});
    this.formError.set('');
    if (!c) return this.fill(null);
    this.api.get<Category>(`/admin/categories/${c.id}`).subscribe({
      next: fresh => this.fill(fresh),
      error: e => this.toast.show(apiErrorMessage(e), 'error')
    });
  }

  private fill(c: Category | null): void {
    this.editing.set(c);
    this.parentId.set(c?.parentId ? String(c.parentId) : '');
    this.slug.set(c?.slug ?? '');
    this.name.set(c?.name ?? '');
    this.intro.set(c?.intro ?? '');
    this.sortOrder.set(String(c?.sortOrder ?? 0));
  }

  /** A category cannot be its own parent or sit under one of its descendants. */
  protected parentOptions = computed(() => {
    const self = this.editing()?.id;
    if (!self) return this.tree();
    const banned = new Set([self]);
    for (const {c} of this.tree()) if (c.parentId && banned.has(c.parentId)) banned.add(c.id);
    return this.tree().filter(({c}) => !banned.has(c.id));
  });

  protected save(): void {
    this.submitted.set(true);
    this.serverFields.set({});
    this.formError.set('');
    const e = this.errors();
    if (e.name || e.slug || this.saving()) return;

    const body: CategoryWrite = {
      parentId: this.parentId() ? Number(this.parentId()) : null, slug: this.slug().trim(), name: this.name().trim(),
      intro: this.intro().trim() || null, sortOrder: Number(this.sortOrder()) || 0
    };
    const editing = this.editing();
    const path = `/admin/categories/${editing?.id}`;
    this.saving.set(true);
    (editing ? this.api.write<Category>('PATCH', path, body, {etagOf: path}) : this.api.write<Category>('POST', '/admin/categories', body)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.show(editing ? 'Đã cập nhật danh mục.' : 'Đã tạo danh mục.', 'success');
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
    this.api.acceptVersion(`/admin/categories/${this.editing()?.id}`, version);
    this.save();
  }

  protected reloadFromServer(): void {
    this.conflict.set(null);
    this.edit(this.editing());
    this.res.reload();
  }

  protected toggle(c: Category): void {
    const path = `/admin/categories/${c.id}`;
    this.toggling.set(c.id);
    this.api.write('POST', `${path}/${c.enabled ? 'deactivate' : 'activate'}`, {}, {version: c.version}).subscribe({
      next: () => {
        this.toggling.set(null);
        this.toast.show(c.enabled ? 'Đã tắt danh mục.' : 'Đã bật danh mục.', 'success');
        this.res.reload();
      },
      error: err => {
        this.toggling.set(null);
        this.toast.show(apiError(err)?.status === 412 ? 'Danh mục vừa được người khác sửa. Đã tải lại danh sách.' : apiErrorMessage(err), 'error');
        this.res.reload();
      }
    });
  }
}

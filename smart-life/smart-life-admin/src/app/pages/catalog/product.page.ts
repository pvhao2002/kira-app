import {ChangeDetectionStrategy, Component, computed, effect, inject, input, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {Router, RouterLink} from '@angular/router';
import {of} from 'rxjs';
import {ApiClient, apiError, apiErrorMessage, Category, fieldErrors, Product, ProductWrite, Variant, VariantWrite} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {formatVnd, utcToVnLocal, vnLocalToUtc} from '../../core/format';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';
import {jsonText, parseJson} from './json-field';
import {OffersPanel} from './offers-panel';
import {bandDraft, BandDraft, bandError, bandToApi, emptyBand, VariantBand} from './variant-band';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

@Component({
  selector: 'app-product-page',
  imports: [FormsModule, RouterLink, ConflictDialog, StateBox, StatusBadge, VariantBand, OffersPanel],
  templateUrl: './product.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductPage {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  /** From the route; absent on /products/new. */
  readonly id = input<string>();
  protected readonly isNew = computed(() => !this.id());
  protected readonly path = computed(() => `/admin/products/${this.id()}`);
  protected readonly canEdit = computed(() => this.auth.can('REVIEWER'));
  protected readonly formatVnd = formatVnd;

  // Keyed on the id: a slow answer for a product left behind is dropped, never shown on the next one.
  protected readonly productRes = rxResource({
    params: () => this.id(),
    stream: ({params}) => params ? this.api.get<Product>(`/admin/products/${params}`) : of(null)
  });
  protected readonly product = computed(() => valueOr(this.productRes, null));
  protected readonly categoriesRes = rxResource({stream: () => this.api.get<Category[]>('/admin/categories')});
  protected readonly categories = computed(() => valueOr(this.categoriesRes, []));

  protected readonly name = signal('');
  protected readonly slug = signal('');
  protected readonly brand = signal('');
  protected readonly modelCode = signal('');
  protected readonly description = signal('');
  protected readonly limitations = signal('');
  protected readonly attributes = signal('');
  protected readonly verifiedAt = signal('');
  protected readonly primaryCategoryId = signal('');
  protected readonly categoryIds = signal<Set<number>>(new Set());
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverFields = signal<Record<string, string>>({});
  protected readonly conflict = signal<unknown>(null);

  protected readonly errors = computed(() => {
    const s = this.serverFields();
    return {
      name: !this.name().trim() ? 'Vui lòng nhập tên sản phẩm' : s['name'] ?? '',
      slug: !SLUG.test(this.slug().trim()) ? 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang' : s['slug'] ?? '',
      attributes: parseJson(this.attributes()).error ?? s['attributes'] ?? '',
      other: Object.entries(s).filter(([k]) => !['name', 'slug', 'attributes'].includes(k)).map(([, v]) => v).join(' ')
    };
  });

  constructor() {
    // Fill once per product: a visibility toggle also updates the resource and must not wipe unsaved edits.
    effect(() => {
      const p = this.product();
      if (p && p.id !== this.filledId) this.fill(p);
    });
  }

  private filledId: number | null = null;

  private fill(p: Product): void {
    this.filledId = p.id;
    this.name.set(p.name);
    this.slug.set(p.slug);
    this.brand.set(p.brand ?? '');
    this.modelCode.set(p.modelCode ?? '');
    this.description.set(p.description ?? '');
    this.limitations.set(p.limitations ?? '');
    this.attributes.set(jsonText(p.attributes));
    this.verifiedAt.set(utcToVnLocal(p.verifiedAt));
    this.primaryCategoryId.set(p.primaryCategoryId ? String(p.primaryCategoryId) : '');
    this.categoryIds.set(new Set(p.categoryIds));
    this.serverFields.set({});
    this.submitted.set(false);
  }

  protected toggleCategory(id: number): void {
    const next = new Set(this.categoryIds());
    if (!next.delete(id)) next.add(id);
    this.categoryIds.set(next);
  }

  protected save(): void {
    this.submitted.set(true);
    this.serverFields.set({});
    const e = this.errors();
    if (e.name || e.slug || e.attributes || this.saving()) return;
    const body: ProductWrite = {
      slug: this.slug().trim(), name: this.name().trim(), brand: this.brand().trim() || null,
      modelCode: this.modelCode().trim() || null, description: this.description().trim() || null,
      limitations: this.limitations().trim() || null, attributes: parseJson(this.attributes()).value ?? null,
      verifiedAt: vnLocalToUtc(this.verifiedAt()) || null,
      primaryCategoryId: this.primaryCategoryId() ? Number(this.primaryCategoryId()) : null,
      categoryIds: [...this.categoryIds()]
    };
    this.saving.set(true);
    const req = this.isNew()
      ? this.api.write<Product>('POST', '/admin/products', body)
      : this.api.write<Product>('PATCH', this.path(), body, {etagOf: this.path()});
    req.subscribe({
      next: p => {
        this.saving.set(false);
        this.toast.show(this.isNew() ? 'Đã tạo sản phẩm.' : 'Đã lưu sản phẩm.', 'success');
        if (this.isNew()) void this.router.navigate(['/products', p.id]);
        else {
          this.productRes.set(p);
          this.fill(p);
        }
      },
      error: err => {
        this.saving.set(false);
        if (apiError(err)?.current) this.conflict.set(err);
        else {
          this.serverFields.set(fieldErrors(err));
          this.toast.show(apiErrorMessage(err), 'error');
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
    this.filledId = null;
    this.productRes.reload();
  }

  protected setVisibility(): void {
    const p = this.product();
    if (!p || this.saving()) return;
    this.saving.set(true);
    this.api.write<Product>('POST', `${this.path()}/${p.visibility === 'PUBLIC' ? 'deactivate' : 'activate'}`, {}, {etagOf: this.path()})
      .subscribe({
        next: next => {
          this.saving.set(false);
          this.toast.show(next.visibility === 'PUBLIC' ? 'Sản phẩm đã hiển thị công khai.' : 'Đã ẩn sản phẩm.', 'success');
          this.productRes.set(next);
        },
        error: err => {
          this.saving.set(false);
          this.toast.show(apiError(err)?.status === 412 ? 'Sản phẩm vừa được người khác sửa. Đã tải lại.' : apiErrorMessage(err), 'error');
          this.productRes.reload();
        }
      });
  }

  // --- variants ---
  protected readonly variantsRes = rxResource({
    params: () => this.id(),
    stream: ({params}) => params ? this.api.get<Variant[]>('/admin/variants', {productId: params}) : of([])
  });
  protected readonly variants = computed(() => valueOr(this.variantsRes, []));
  protected readonly variantOpen = signal(false);
  protected readonly vConflict = signal<unknown>(null);

  protected overwriteVariant(version: number): void {
    this.vConflict.set(null);
    this.api.acceptVersion(`/admin/variants/${this.variantEditing()?.id}`, version);
    this.saveVariant();
  }

  protected reloadVariant(): void {
    this.vConflict.set(null);
    this.editVariant(this.variantEditing());
    this.variantsRes.reload();
  }
  protected readonly variantEditing = signal<Variant | null>(null);
  protected readonly vCode = signal('');
  protected readonly vLabel = signal('');
  protected readonly vDefault = signal(false);
  protected readonly vSpec = signal('');
  protected readonly vBand = signal<BandDraft>(emptyBand());
  protected readonly vSubmitted = signal(false);
  protected readonly vServer = signal<Record<string, string>>({});
  protected readonly vError = signal('');
  protected readonly selectedVariant = signal<Variant | null>(null);

  protected readonly vErrors = computed(() => {
    const s = this.vServer();
    return {
      code: !SLUG.test(this.vCode().trim()) ? 'Mã biến thể chỉ gồm chữ thường không dấu, số và dấu gạch ngang' : s['code'] ?? '',
      spec: parseJson(this.vSpec()).error ?? s['spec'] ?? '',
      band: bandError(this.vBand()) || (Object.entries(s).find(([k]) => k.startsWith('priceBand'))?.[1] ?? '')
    };
  });

  protected bandText(v: Variant): string {
    return v.priceBand ? `${formatVnd(v.priceBand.minVnd)} – ${formatVnd(v.priceBand.maxVnd)}` : '—';
  }

  protected editVariant(v: Variant | null): void {
    this.vSubmitted.set(false);
    this.vServer.set({});
    this.vError.set('');
    if (!v) return this.fillVariant(null);
    this.api.get<Variant>(`/admin/variants/${v.id}`).subscribe({
      next: fresh => this.fillVariant(fresh),
      error: e => this.toast.show(apiErrorMessage(e), 'error')
    });
  }

  private fillVariant(v: Variant | null): void {
    this.variantOpen.set(true);
    this.variantEditing.set(v);
    this.vCode.set(v?.code ?? (this.variants().length ? '' : 'mac-dinh'));
    this.vLabel.set(v?.label ?? '');
    this.vDefault.set(v?.isDefault ?? !this.variants().length);
    this.vSpec.set(jsonText(v?.spec));
    this.vBand.set(bandDraft(v?.priceBand ?? null));
  }

  protected saveVariant(): void {
    this.vSubmitted.set(true);
    this.vServer.set({});
    this.vError.set('');
    const e = this.vErrors();
    if (e.code || e.spec || e.band || this.saving()) return;
    const editing = this.variantEditing();
    const body: VariantWrite = {
      productId: Number(this.id()), code: this.vCode().trim(), label: this.vLabel().trim() || null,
      spec: parseJson(this.vSpec()).value ?? null, isDefault: this.vDefault(), priceBand: bandToApi(this.vBand())
    };
    const path = `/admin/variants/${editing?.id}`;
    this.saving.set(true);
    (editing ? this.api.write<Variant>('PATCH', path, body, {etagOf: path}) : this.api.write<Variant>('POST', '/admin/variants', body)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.show(editing ? 'Đã lưu biến thể.' : 'Đã tạo biến thể.', 'success');
        this.variantOpen.set(false);
        this.variantsRes.reload();
      },
      error: err => {
        this.saving.set(false);
        if (apiError(err)?.current) this.vConflict.set(err);
        else {
          this.vServer.set(fieldErrors(err));
          this.vError.set(apiErrorMessage(err));
        }
      }
    });
  }

  protected toggleVariant(v: Variant): void {
    const path = `/admin/variants/${v.id}`;
    this.saving.set(true);
    this.api.write('POST', `${path}/${v.enabled ? 'deactivate' : 'activate'}`, {}, {version: v.version}).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.show(v.enabled ? 'Đã tắt biến thể.' : 'Đã bật biến thể.', 'success');
        this.variantsRes.reload();
      },
      error: err => {
        this.saving.set(false);
        this.toast.show(apiError(err)?.status === 412 ? 'Biến thể vừa được người khác sửa. Đã tải lại.' : apiErrorMessage(err), 'error');
        this.variantsRes.reload();
      }
    });
  }
}

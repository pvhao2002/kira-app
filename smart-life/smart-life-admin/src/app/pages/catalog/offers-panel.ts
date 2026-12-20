import {ChangeDetectionStrategy, Component, computed, inject, input, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {ApiClient, apiError, apiErrorMessage, fieldErrors, Offer, OfferWrite, PriceBasis, Shop, Stock, Variant} from '../../core/api';
import {formatVn, formatVnd, utcToVnLocal, vnLocalToUtc} from '../../core/format';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';
import {OfferLinks} from './offer-links';

const STOCK: Record<Stock, string> = {IN_STOCK: 'Còn hàng', OUT_OF_STOCK: 'Hết hàng', UNKNOWN: 'Chưa rõ'};
const BASIS: Record<PriceBasis, string> = {STANDARD: 'Giá thường', VOUCHER: 'Sau voucher', MEMBER: 'Giá thành viên', BUNDLE: 'Theo combo'};

/** Offers of one variant (Task 2.3): where it is sold, at what price, and their affiliate links. */
@Component({
  selector: 'app-offers-panel',
  imports: [FormsModule, ConflictDialog, StateBox, StatusBadge, OfferLinks],
  templateUrl: './offers-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OffersPanel {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  readonly variant = input.required<Variant>();
  readonly canEdit = input(false);
  protected readonly stockOptions = Object.entries(STOCK) as [Stock, string][];
  protected readonly basisOptions = Object.entries(BASIS) as [PriceBasis, string][];
  protected readonly stockLabel = (s: Stock) => STOCK[s];
  protected readonly basisLabel = (b: PriceBasis) => BASIS[b];
  protected readonly formatVn = formatVn;
  protected readonly formatVnd = formatVnd;

  protected readonly res = rxResource({
    params: () => this.variant().id,
    stream: ({params}) => this.api.get<Offer[]>('/admin/offers', {variantId: params})
  });
  protected readonly offers = computed(() => valueOr(this.res, []));
  protected readonly shopsRes = rxResource({stream: () => this.api.get<Shop[]>('/admin/shops')});
  protected readonly shops = computed(() => valueOr(this.shopsRes, []));
  protected readonly selectedOffer = signal<number | null>(null);

  protected readonly open = signal(false);
  protected readonly editing = signal<Offer | null>(null);
  protected readonly conflict = signal<unknown>(null);

  protected overwrite(version: number): void {
    this.conflict.set(null);
    this.api.acceptVersion(`/admin/offers/${this.editing()?.id}`, version);
    this.save();
  }

  protected reloadFromServer(): void {
    this.conflict.set(null);
    this.edit(this.editing());
    this.res.reload();
  }
  protected readonly shopId = signal('');
  protected readonly externalRef = signal('');
  protected readonly shopOfferRef = signal('');
  protected readonly price = signal('');
  protected readonly stock = signal<Stock>('UNKNOWN');
  protected readonly priceBasis = signal<PriceBasis>('STANDARD');
  protected readonly checkedAt = signal('');
  protected readonly validUntil = signal('');
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly server = signal<Record<string, string>>({});
  protected readonly formError = signal('');

  protected readonly errors = computed(() => {
    const s = this.server();
    const price = this.price().trim();
    return {
      shopId: !this.shopId() ? 'Vui lòng chọn shop' : s['shopId'] ?? '',
      externalRef: !this.externalRef().trim() ? 'Vui lòng nhập mã offer' : s['externalRef'] ?? '',
      price: price && !/^\d{1,12}$/.test(price) ? 'Giá là số nguyên đồng, không âm' : s['priceVnd'] ?? ''
    };
  });

  protected shopName(id: number): string {
    return this.shops().find(s => s.id === id)?.displayName ?? `#${id}`;
  }

  protected edit(o: Offer | null): void {
    this.submitted.set(false);
    this.server.set({});
    this.formError.set('');
    if (!o) return this.fill(null);
    this.api.get<Offer>(`/admin/offers/${o.id}`).subscribe({
      next: fresh => this.fill(fresh),
      error: e => this.toast.show(apiErrorMessage(e), 'error')
    });
  }

  private fill(o: Offer | null): void {
    this.open.set(true);
    this.editing.set(o);
    this.shopId.set(o ? String(o.shopId) : '');
    this.externalRef.set(o?.externalRef ?? '');
    this.shopOfferRef.set(o?.shopOfferRef ?? '');
    this.price.set(o?.priceVnd != null ? String(o.priceVnd) : '');
    this.stock.set(o?.stock ?? 'UNKNOWN');
    this.priceBasis.set(o?.priceBasis ?? 'STANDARD');
    this.checkedAt.set(utcToVnLocal(o?.checkedAt));
    this.validUntil.set(utcToVnLocal(o?.validUntil));
  }

  protected save(): void {
    this.submitted.set(true);
    this.server.set({});
    this.formError.set('');
    const e = this.errors();
    if (e.shopId || e.externalRef || e.price || this.busy()) return;
    const editing = this.editing();
    const body: OfferWrite = {
      variantId: this.variant().id, shopId: Number(this.shopId()), externalRef: this.externalRef().trim(),
      shopOfferRef: this.shopOfferRef().trim() || null, priceVnd: this.price().trim() ? Number(this.price()) : null,
      stock: this.stock(), priceBasis: this.priceBasis(),
      checkedAt: vnLocalToUtc(this.checkedAt()) || null, validUntil: vnLocalToUtc(this.validUntil()) || null
    };
    const path = `/admin/offers/${editing?.id}`;
    this.busy.set(true);
    (editing ? this.api.write<Offer>('PATCH', path, body, {etagOf: path}) : this.api.write<Offer>('POST', '/admin/offers', body)).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(editing ? 'Đã lưu offer.' : 'Đã tạo offer.', 'success');
        this.open.set(false);
        this.res.reload();
      },
      error: err => {
        this.busy.set(false);
        if (apiError(err)?.current) this.conflict.set(err);
        else {
          this.server.set(fieldErrors(err));
          this.formError.set(apiErrorMessage(err));
        }
      }
    });
  }

  protected toggle(o: Offer): void {
    const path = `/admin/offers/${o.id}`;
    this.busy.set(true);
    this.api.write('POST', `${path}/${o.status === 'ACTIVE' ? 'deactivate' : 'activate'}`, {}, {version: o.version}).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(o.status === 'ACTIVE' ? 'Đã tắt offer.' : 'Đã bật offer.', 'success');
        this.res.reload();
      },
      error: err => {
        this.busy.set(false);
        this.toast.show(apiError(err)?.status === 412 ? 'Offer vừa được người khác sửa. Đã tải lại.' : apiErrorMessage(err), 'error');
        this.res.reload();
      }
    });
  }
}

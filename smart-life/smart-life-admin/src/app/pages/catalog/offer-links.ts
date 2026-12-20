import {ChangeDetectionStrategy, Component, computed, inject, input, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {AffiliateLink, ApiClient, apiError, apiErrorMessage, Campaign, fieldErrors} from '../../core/api';
import {formatVn} from '../../core/format';
import {ToastService} from '../../core/toast';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';


/** Affiliate links of one offer: append-only, a new URL closes the open one (Task 2.3). */
@Component({
  selector: 'app-offer-links',
  imports: [FormsModule, StateBox, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="flex flex-col gap-3" aria-labelledby="links-title">
      <h3 id="links-title" class="text-sm font-semibold">Link affiliate</h3>
      <app-state-box [loading]="res.isLoading()" [error]="res.error()" [empty]="!rows().length" (retry)="res.reload()" [rows]="2"
                     emptyTitle="Chưa có link" emptyText="Dán link affiliate đã duyệt để offer có nút mua.">
        <div class="table-wrap">
          <table class="tbl" data-testid="links-table">
            <thead><tr><th scope="col">#</th><th scope="col">Link</th><th scope="col">Chiến dịch</th><th scope="col">Hiệu lực</th><th scope="col">Trạng thái</th>
              @if (canEdit()) { <th scope="col"><span class="sr-only">Thao tác</span></th> }</tr></thead>
            <tbody>
              @for (l of rows(); track l.id) {
                <tr>
                  <td class="num">{{ l.seq }}</td>
                  <td class="whitespace-nowrap font-mono">{{ l.url }}</td>
                  <td class="whitespace-nowrap">{{ campaignCode(l.campaignId) }}</td>
                  <td class="whitespace-nowrap">{{ fmt(l.startsAt) }} → {{ l.endsAt ? fmt(l.endsAt) : 'nay' }}</td>
                  <td><app-status-badge [status]="l.endsAt && l.state !== 'REVOKED' ? 'REPLACED' : l.state"/></td>
                  @if (canEdit()) {
                    <td><div class="flex justify-end">
                      @if (l.state !== 'REVOKED' && !l.endsAt) {
                        <button type="button" class="btn btn-sm" [disabled]="busy()" (click)="toggle(l)">{{ l.state === 'ACTIVE' ? 'Tắt' : 'Bật' }}</button>
                      }
                    </div></td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      </app-state-box>

      @if (canEdit()) {
        <form class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end" (ngSubmit)="save()" novalidate>
          <div>
            <label class="label" [for]="'link-url-' + offerId()">{{ rows().length ? 'Thay bằng link mới' : 'Link affiliate' }}</label>
            <input [id]="'link-url-' + offerId()" name="url" class="input font-mono" type="url" autocomplete="off" spellcheck="false"
                   placeholder="https://shopee.vn/…" [value]="url()" (input)="url.set($any($event.target).value)" [attr.aria-invalid]="!!error()"
                   [attr.aria-describedby]="'link-error-' + offerId()" data-testid="link-url">
          </div>
          <div>
            <label class="label" [for]="'link-campaign-' + offerId()">Chiến dịch</label>
            <select [id]="'link-campaign-' + offerId()" name="campaignId" class="input" [(ngModel)]="campaignId">
              <option value="">Mặc định</option>
              @for (c of campaigns(); track c.id) { <option [value]="c.id">{{ c.code }}</option> }
            </select>
          </div>
          <button type="submit" class="btn btn-primary" [disabled]="busy()" data-testid="link-save">{{ busy() ? 'Đang lưu…' : 'Lưu link' }}</button>
          @if (error()) { <p [id]="'link-error-' + offerId()" class="field-error sm:col-span-3" role="alert">{{ error() }}</p> }
        </form>
      }
    </section>`
})
export class OfferLinks {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  readonly offerId = input.required<number>();
  readonly canEdit = input(false);

  protected readonly campaignsRes = rxResource({stream: () => this.api.get<Campaign[]>('/admin/campaigns')});
  protected readonly campaigns = computed(() => valueOr(this.campaignsRes, []));
  protected readonly res = rxResource({
    params: () => this.offerId(),
    stream: ({params}) => this.api.get<AffiliateLink[]>('/admin/links', {offerId: params})
  });
  protected readonly rows = computed(() => [...valueOr(this.res, [])].sort((a, b) => b.seq - a.seq));

  protected readonly url = signal('');
  protected readonly campaignId = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly fmt = formatVn;

  protected campaignCode(id: number): string {
    return this.campaigns().find(c => c.id === id)?.code ?? `#${id}`;
  }

  protected save(): void {
    const url = this.url().trim();
    this.error.set(/^https:\/\/\S+$/.test(url) ? '' : 'Link phải bắt đầu bằng https://');
    if (this.error() || this.busy()) return;
    this.busy.set(true);
    this.api.write<AffiliateLink>('POST', '/admin/links', {
      offerId: this.offerId(), url, campaignId: this.campaignId() ? Number(this.campaignId()) : null
    }).subscribe({
      next: () => {
        this.busy.set(false);
        this.url.set(''); // the full URL leaves the page once it is saved
        this.toast.show('Đã lưu link affiliate.', 'success');
        this.res.reload();
      },
      error: err => {
        this.busy.set(false);
        this.error.set(fieldErrors(err)['url'] ?? apiErrorMessage(err));
      }
    });
  }

  protected toggle(l: AffiliateLink): void {
    const path = `/admin/links/${l.id}`;
    this.busy.set(true);
    this.api.write('POST', `${path}/${l.state === 'ACTIVE' ? 'deactivate' : 'activate'}`, {}, {version: l.version}).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(l.state === 'ACTIVE' ? 'Đã tắt link.' : 'Đã bật link.', 'success');
        this.res.reload();
      },
      error: err => {
        this.busy.set(false);
        this.toast.show(apiError(err)?.status === 412 ? 'Link vừa được người khác sửa. Đã tải lại.' : apiErrorMessage(err), 'error');
        this.res.reload();
      }
    });
  }
}

import {ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {ApiClient, Page, Product} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {formatVn} from '../../core/format';
import {PageNav} from '../../shared/page-nav';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';

const SIZE = 20;

@Component({
  selector: 'app-products-page',
  imports: [FormsModule, RouterLink, PageNav, StateBox, StatusBadge],
  templateUrl: './products.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductsPage {
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  protected readonly canEdit = computed(() => this.auth.can('REVIEWER'));
  protected readonly formatVn = formatVn;

  protected readonly searchDraft = signal('');
  protected readonly search = signal('');
  protected readonly page = linkedSignal({source: this.search, computation: () => 0});
  protected readonly products = rxResource({
    params: () => ({q: this.search(), page: this.page(), size: SIZE}),
    stream: ({params}) => this.api.get<Page<Product>>('/admin/products', params)
  });
  protected readonly rows = computed(() => valueOr(this.products, null)?.items ?? []);
  protected readonly hasNext = computed(() => this.rows().length === SIZE);

  protected applySearch(): void {
    this.search.set(this.searchDraft().trim());
  }
}

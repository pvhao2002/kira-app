import {ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {ApiClient, ArticleListItem, ArticleState, Page} from '../../core/api';
import {formatVn} from '../../core/format';
import {PageNav} from '../../shared/page-nav';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';

const SIZE = 20;

@Component({
  selector: 'app-articles-page',
  imports: [FormsModule, RouterLink, PageNav, StateBox, StatusBadge],
  templateUrl: './articles.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ArticlesPage {
  private readonly api = inject(ApiClient);
  protected readonly formatVn = formatVn;

  protected readonly searchDraft = signal('');
  protected readonly search = signal('');
  protected readonly state = signal<ArticleState | ''>('');
  private readonly filters = computed(() => ({q: this.search(), state: this.state()}));
  /** Any filter change returns to the first page. */
  protected readonly page = linkedSignal({source: this.filters, computation: () => 0});
  protected readonly articles = rxResource({
    params: () => ({...this.filters(), page: this.page(), size: SIZE}),
    stream: ({params}) => this.api.get<Page<ArticleListItem>>('/admin/articles', params)
  });
  protected readonly rows = computed(() => valueOr(this.articles, null)?.items ?? []);
  protected readonly hasNext = computed(() => this.rows().length === SIZE);

  protected applySearch(): void {
    this.search.set(this.searchDraft().trim());
  }
}

import {ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {ApiClient, apiError, apiErrorMessage, fieldErrors, Page, Synonym, SynonymWrite} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {formatVn} from '../../core/format';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {PageNav} from '../../shared/page-nav';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';

const SIZE = 20;

/** Search synonyms: editors draft, reviewers turn them on (spec §4.1 Search & SEO, P0 part). */
@Component({
  selector: 'app-synonyms-page',
  imports: [FormsModule, ConflictDialog, PageNav, StateBox, StatusBadge],
  templateUrl: './synonyms.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SynonymsPage {
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthStore);
  protected readonly canReview = computed(() => this.auth.can('REVIEWER'));
  protected readonly formatVn = formatVn;

  protected readonly searchDraft = signal('');
  protected readonly search = signal('');
  protected readonly state = signal<'' | 'DRAFT' | 'ACTIVE'>('');
  private readonly filters = computed(() => ({q: this.search(), state: this.state()}));
  protected readonly page = linkedSignal({source: this.filters, computation: () => 0});
  protected readonly res = rxResource({
    params: () => ({...this.filters(), page: this.page(), size: SIZE}),
    stream: ({params}) => this.api.get<Page<Synonym>>('/admin/synonyms', params)
  });
  protected readonly rows = computed(() => valueOr(this.res, null)?.items ?? []);
  protected readonly hasNext = computed(() => this.rows().length === SIZE);

  protected readonly editing = signal<Synonym | null>(null);
  protected readonly term = signal('');
  protected readonly expansions = signal('');
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverFields = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly conflict = signal<unknown>(null);
  protected readonly toggling = signal<number | null>(null);
  /** Editors may only change drafts; an active rule is a reviewer's (API rule). */
  protected readonly locked = computed(() => this.editing()?.state === 'ACTIVE' && !this.canReview());

  private readonly expansionList = computed(() => this.expansions().split('\n').map(s => s.trim()).filter(Boolean));
  protected readonly errors = computed(() => {
    const s = this.serverFields();
    const list = this.expansionList();
    return {
      term: !this.term().trim() ? 'Vui lòng nhập từ khóa' : s['term'] ?? '',
      expansions: !list.length ? 'Nhập ít nhất một từ mở rộng' : list.length > 20 ? 'Tối đa 20 từ mở rộng' : s['expansions'] ?? ''
    };
  });

  protected applySearch(): void {
    this.search.set(this.searchDraft().trim());
  }

  protected edit(r: Synonym | null): void {
    this.submitted.set(false);
    this.serverFields.set({});
    this.formError.set('');
    if (!r) return this.fill(null);
    this.api.get<Synonym>(`/admin/synonyms/${r.id}`).subscribe({
      next: fresh => this.fill(fresh),
      error: e => this.toast.show(apiErrorMessage(e), 'error')
    });
  }

  private fill(r: Synonym | null): void {
    this.editing.set(r);
    this.term.set(r?.term ?? '');
    this.expansions.set(r?.expansions.join('\n') ?? '');
  }

  protected save(): void {
    this.submitted.set(true);
    this.serverFields.set({});
    this.formError.set('');
    const e = this.errors();
    if (e.term || e.expansions || this.locked() || this.saving()) return;
    const body: SynonymWrite = {term: this.term().trim(), expansions: this.expansionList()};
    const editing = this.editing();
    const path = `/admin/synonyms/${editing?.id}`;
    this.saving.set(true);
    (editing ? this.api.write<Synonym>('PATCH', path, body, {etagOf: path}) : this.api.write<Synonym>('POST', '/admin/synonyms', body)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.show(editing ? 'Đã lưu synonym.' : 'Đã tạo synonym (bản nháp).', 'success');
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
    this.api.acceptVersion(`/admin/synonyms/${this.editing()?.id}`, version);
    this.save();
  }

  protected reloadFromServer(): void {
    this.conflict.set(null);
    this.edit(this.editing());
    this.res.reload();
  }

  protected toggle(r: Synonym): void {
    const path = `/admin/synonyms/${r.id}`;
    this.toggling.set(r.id);
    this.api.write('POST', `${path}/${r.state === 'ACTIVE' ? 'deactivate' : 'activate'}`, {}, {version: r.version}).subscribe({
      next: () => {
        this.toggling.set(null);
        this.toast.show(r.state === 'ACTIVE' ? 'Đã tắt synonym.' : 'Đã bật synonym.', 'success');
        this.res.reload();
      },
      error: err => {
        this.toggling.set(null);
        // A cycle or a term already active comes back with the API's own explanation.
        this.toast.show(apiError(err)?.status === 412 ? 'Synonym vừa được người khác sửa. Đã tải lại danh sách.' : apiErrorMessage(err), 'error');
        this.res.reload();
      }
    });
  }
}

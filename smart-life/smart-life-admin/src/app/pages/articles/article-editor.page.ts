import {ChangeDetectionStrategy, Component, computed, effect, inject, input, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {Router, RouterLink} from '@angular/router';
import {
  ActionBody, ApiClient, apiError, apiErrorMessage, Article, ArticleAction, ArticleWrite, Author, Category, fieldErrors
} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {formatVn} from '../../core/format';
import {ToastService} from '../../core/toast';
import {ConflictDialog} from '../../shared/conflict-dialog/conflict-dialog';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';
import {StatusBadge} from '../../shared/status-badge';
import {ApproveDialog} from './approve-dialog';
import {ArticlePreview} from './article-preview';
import {BlockEditor} from './block-editor';
import {Block} from './blocks';
import {actionsFor, WorkflowButton} from './workflow';
import {ScheduleForm} from './schedule-form';

@Component({
  selector: 'app-article-editor-page',
  imports: [FormsModule, RouterLink, StateBox, StatusBadge, ConflictDialog, ApproveDialog, ArticlePreview, BlockEditor, ScheduleForm],
  templateUrl: './article-editor.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ArticleEditorPage {
  /** Route param; absent on /articles/new. */
  readonly id = input<string>();
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly formatVn = formatVn;

  protected readonly tab = signal<'content' | 'preview'>('content');
  protected readonly loading = signal(false);
  protected readonly loadError = signal<unknown>(null);
  protected readonly article = signal<Article | null>(null);

  // ----- the form -----
  protected readonly title = signal('');
  protected readonly slug = signal('');
  protected readonly type = signal<'GUIDE' | 'LIST'>('GUIDE');
  protected readonly authorId = signal('');
  protected readonly summary = signal('');
  protected readonly seoTitle = signal('');
  protected readonly seoDescription = signal('');
  protected readonly ogImage = signal('');
  protected readonly primaryCategoryId = signal('');
  protected readonly categoryIds = signal<ReadonlySet<number>>(new Set());
  protected readonly blocks = signal<Block[]>([]);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverFields = signal<Record<string, string>>({});
  /** The form as last loaded or saved; differs from body() while there are unsaved edits. */
  private readonly saved = signal('');
  protected readonly dirty = computed(() => this.saved() !== JSON.stringify(this.body()));
  protected readonly conflict = signal<unknown>(null);

  // ----- workflow -----
  protected readonly acting = signal<ArticleAction | null>(null);
  protected readonly approveOpen = signal(false);
  /** The action waiting for its reason (reject, unpublish). */
  protected readonly reasonFor = signal<'reject' | 'unpublish' | null>(null);
  protected readonly reason = signal('');
  protected readonly reasonError = signal('');

  protected readonly authorsRes = rxResource({stream: () => this.api.get<Author[]>('/admin/authors')});
  protected readonly categoriesRes = rxResource({stream: () => this.api.get<Category[]>('/admin/categories')});
  protected readonly authors = computed(() => valueOr(this.authorsRes, []));
  protected readonly categories = computed(() => valueOr(this.categoriesRes, []).filter(c => c.enabled || this.categoryIds().has(c.id)));

  protected readonly isNew = computed(() => !this.id());
  private readonly path = computed(() => `/admin/articles/${this.id()}`);
  protected readonly revision = computed(() => this.article()?.revision ?? null);
  protected readonly actions = computed<WorkflowButton[]>(() => {
    const a = this.article();
    return a ? actionsFor(a.state, a.revision.workflowState, role => this.auth.can(role)) : [];
  });
  protected readonly canSchedule = computed(() => this.actions().some(b => b.action === 'schedule'));
  /** Editing anything past a draft starts a new draft (and cancels a schedule): say so before it happens. */
  protected readonly editStartsDraft = computed(() => !!this.revision() && this.revision()!.workflowState !== 'DRAFT');

  protected readonly errors = computed(() => {
    const server = this.serverFields();
    return {
      title: !this.title().trim() ? 'Vui lòng nhập tiêu đề' : /[<>]/.test(this.title()) ? 'Tiêu đề không được chứa < hoặc >' : server['title'] ?? '',
      authorId: !this.authorId() ? 'Vui lòng chọn tác giả' : server['authorId'] ?? '',
      slug: server['slug'] ?? '',
      summary: server['summary'] ?? '',
      seoTitle: server['seo.title'] ?? '',
      seoDescription: server['seo.description'] ?? '',
      ogImage: server['seo.ogImageMediaId'] ?? ''
    };
  });

  constructor() {
    effect(() => {
      if (this.id()) this.load();
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    const id = this.id();
    this.api.get<Article>(this.path()).subscribe({
      next: a => {
        if (id !== this.id()) return; // a newer article was opened meanwhile
        this.loading.set(false);
        this.fill(a);
      },
      error: e => {
        this.loading.set(false);
        this.loadError.set(e);
      }
    });
  }

  private fill(a: Article): void {
    const r = a.revision;
    this.article.set(a);
    this.title.set(r.title);
    this.slug.set(a.slug);
    this.type.set(a.type);
    this.authorId.set(String(a.authorId));
    this.summary.set(r.summary ?? '');
    this.seoTitle.set(r.seo?.title ?? '');
    this.seoDescription.set(r.seo?.description ?? '');
    this.ogImage.set(r.seo?.ogImageMediaId ? String(r.seo.ogImageMediaId) : '');
    this.primaryCategoryId.set(a.primaryCategoryId ? String(a.primaryCategoryId) : '');
    this.categoryIds.set(new Set(a.categoryIds));
    this.blocks.set(r.blocks as Block[]);
    this.serverFields.set({});
    this.submitted.set(false);
    this.saved.set(JSON.stringify(this.body()));
  }

  protected toggleCategory(id: number): void {
    const next = new Set(this.categoryIds());
    if (!next.delete(id)) next.add(id);
    this.categoryIds.set(next);
  }

  private body(): ArticleWrite {
    const seo = {title: this.seoTitle().trim() || null, description: this.seoDescription().trim() || null, ogImageMediaId: this.ogImage() ? Number(this.ogImage()) : null};
    return {
      slug: this.slug().trim() || null,
      title: this.title().trim(),
      type: this.type(),
      authorId: Number(this.authorId()),
      summary: this.summary().trim() || null,
      blocks: this.blocks(),
      seo: seo.title || seo.description || seo.ogImageMediaId ? seo : null,
      primaryCategoryId: this.primaryCategoryId() ? Number(this.primaryCategoryId()) : null,
      categoryIds: [...this.categoryIds()]
    };
  }

  protected save(): void {
    this.submitted.set(true);
    this.serverFields.set({});
    const e = this.errors();
    if (e.title || e.authorId || this.saving()) return;

    this.saving.set(true);
    const request = this.isNew()
      ? this.api.write<Article>('POST', '/admin/articles', this.body())
      : this.api.write<Article>('PATCH', this.path(), this.body(), {etagOf: this.path()});
    request.subscribe({
      next: a => {
        this.saving.set(false);
        this.toast.show(this.isNew() ? 'Đã tạo bài viết.' : 'Đã lưu bài viết.', 'success');
        if (this.isNew()) void this.router.navigate(['/articles', a.id]);
        else this.fill(a);
      },
      error: err => {
        this.saving.set(false);
        if (apiError(err)?.current) this.conflict.set(err);
        else if (err.status === 422) {
          this.serverFields.set(fieldErrors(err));
          this.toast.show(apiErrorMessage(err), 'error');
        } else this.toast.show(apiErrorMessage(err), 'error');
      }
    });
  }

  /** 412: keep the user's edit and save it over the server's version. */
  protected overwrite(version: number): void {
    this.conflict.set(null);
    this.api.acceptVersion(this.path(), version);
    this.save();
  }

  protected reloadFromServer(): void {
    this.conflict.set(null);
    this.load();
  }

  protected click(b: WorkflowButton): void {
    // An action moves the saved revision; unsaved edits would be dropped by the reload that follows.
    if (this.dirty()) {
      this.toast.show('Hãy lưu thay đổi trước khi chuyển trạng thái.', 'error');
      return;
    }
    if (b.action === 'approve') this.approveOpen.set(true);
    else if (b.action === 'reject' || b.action === 'unpublish') {
      this.reason.set('');
      this.reasonError.set('');
      this.reasonFor.set(b.action);
    } else this.act(b.action, {});
  }

  protected confirmReason(): void {
    const action = this.reasonFor();
    const reason = this.reason().trim();
    this.reasonError.set(action === 'unpublish' && !reason ? 'Vui lòng ghi lý do gỡ bài.' : '');
    if (action && !this.reasonError()) this.act(action, {reason: reason || undefined});
  }

  /** One Idempotency-Key per click: the client reuses it if the request has to be sent again. */
  protected act(action: ArticleAction, extra: ActionBody): void {
    const a = this.article();
    if (!a || this.acting()) return;
    this.acting.set(action);
    this.api.write('POST', `${this.path()}/${action}`, {revisionId: a.revision.id, ...extra}, {etagOf: this.path(), key: this.api.newKey()})
      .subscribe({
        next: () => {
          this.acting.set(null);
          this.approveOpen.set(false);
          this.reasonFor.set(null);
          this.toast.show(DONE[action], 'success');
          this.load();
        },
        error: err => {
          this.acting.set(null);
          // An action is never replayed over someone else's change: show the latest instead.
          if (apiError(err)?.status === 412) {
            this.approveOpen.set(false);
            this.toast.show('Bài đã được người khác sửa. Đã tải bản mới nhất.', 'error');
            this.load();
          } else this.toast.show(apiErrorMessage(err), 'error');
        }
      });
  }
}

const DONE: Record<ArticleAction, string> = {
  submit: 'Đã gửi duyệt.',
  reject: 'Đã trả bài về bản nháp.',
  approve: 'Đã duyệt bài.',
  schedule: 'Đã hẹn giờ xuất bản.',
  'cancel-schedule': 'Đã hủy hẹn giờ.',
  publish: 'Đã xuất bản. Trang công khai sẽ cập nhật trong ít phút.',
  unpublish: 'Đã gỡ bài.',
  restore: 'Đã khôi phục thành bản nháp mới.',
  archive: 'Đã lưu trữ bài.'
};

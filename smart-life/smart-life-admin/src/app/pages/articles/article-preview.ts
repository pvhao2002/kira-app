import {ChangeDetectionStrategy, Component, computed, inject, input, signal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {ApiClient} from '../../core/api';
import {formatVn} from '../../core/format';
import {valueOr} from '../../shared/resource.util';
import {StateBox} from '../../shared/state-box';

interface Source {width: number; url: string;}
interface Image {alt: string; sources: Source[];}
interface Card {name: string; variantLabel: string | null; image: Image | null; reason: string | null; limitation: string | null; ctaMode: string;}
/** A resolved block from the preview API: product, image and collection blocks come back already joined. */
interface PreviewBlock {
  type: string; blockId: string;
  inlines?: {text: string; marks?: string[] | null; href?: string | null}[];
  level?: number; text?: string; ordered?: boolean; items?: (string | {question: string; answer: string})[];
  caption?: string | null; header?: string[]; rows?: string[][]; image?: Image; title?: string | null; videoId?: string;
  source?: string; url?: string | null; note?: string | null; card?: Card; slug?: string;
}
interface ArticlePage {title: string; summary: string | null; author: {displayName: string} | null; updatedAt: string; blocks: PreviewBlock[];}

/** The saved revision as the public page will get it, at a phone (360) or desktop (1280) width. */
@Component({
  selector: 'app-article-preview',
  imports: [StateBox],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './article-preview.html'
})
export class ArticlePreview {
  private readonly api = inject(ApiClient);
  readonly articleId = input.required<number>();
  readonly revisionId = input.required<number>();

  protected readonly width = signal<360 | 1280>(360);
  protected readonly formatVn = formatVn;
  protected readonly page = rxResource({
    params: () => ({a: this.articleId(), r: this.revisionId()}),
    stream: ({params}) => this.api.get<ArticlePage>(`/admin/articles/${params.a}/revisions/${params.r}/preview`)
  });
  protected readonly article = computed(() => valueOr(this.page, null));

  /** The widest rendition: the frame is at most 1280 px wide. */
  protected src(image: Image | null | undefined): string {
    return image?.sources.at(-1)?.url ?? '';
  }

  protected qa(item: string | {question: string; answer: string}): {question: string; answer: string} {
    return typeof item === 'string' ? {question: item, answer: ''} : item;
  }

  protected text(item: string | {question: string; answer: string}): string {
    return typeof item === 'string' ? item : item.question;
  }
}

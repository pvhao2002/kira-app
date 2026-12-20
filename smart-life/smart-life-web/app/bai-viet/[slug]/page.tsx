import type {Metadata} from 'next';
import Link from 'next/link';
import {Blocks, hasCommercial} from '@/components/blocks/Blocks';
import {ArticleList, Breadcrumb, Disclosure, JsonLd} from '@/components/Chrome';
import {api} from '@/lib/api';
import {vnDate} from '@/lib/format';
import {articleJsonLd, breadcrumbJsonLd, canonical} from '@/lib/seo';

export const revalidate = 86400; // spec §10.1; cards carry no money, links kept only with ≥ 24 h left
export const generateStaticParams = async () => []; // rendered on first request, then cached

type Props = {params: Promise<{slug: string}>};

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const a = await api.article((await params).slug);
  const og = a.seo.ogImage?.sources.at(-1);
  return {
    title: a.seo.title || a.title,
    description: a.seo.description || a.summary || undefined,
    alternates: {canonical: canonical(a.seo.canonicalPath)},
    openGraph: {type: 'article', title: a.title, description: a.summary ?? undefined, url: canonical(a.seo.canonicalPath),
      publishedTime: a.publishedAt, modifiedTime: a.updatedAt, images: og ? [{url: og.url, alt: a.seo.ogImage!.alt}] : undefined},
    other: {'sl-revision': String(a.revisionId)} // read by Task 5.1 to confirm a revalidation landed
  };
}

export default async function ArticlePage({params}: Props) {
  const a = await api.article((await params).slug);
  const now = new Date();
  const toc = a.blocks.filter(b => b.type === 'heading' && Number(b.level) === 2);
  const commercial = hasCommercial(a.blocks);
  return (
    <article className="wrap py-6 sm:py-10">
      <JsonLd data={articleJsonLd(a)}/>
      {a.breadcrumb.length > 1 && <JsonLd data={breadcrumbJsonLd(a.breadcrumb)}/>}
      <div className="measure mx-auto">
        <Breadcrumb crumbs={a.breadcrumb}/>
        <header className="mt-4 font-sans">
          <h1 className="text-[1.875rem] font-bold leading-tight tracking-tight sm:text-4xl">{a.title}</h1>
          {a.summary && <p className="mt-3 font-serif text-lg text-muted">{a.summary}</p>}
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
            {a.author && (
              <div><dt className="inline">Viết bởi </dt><dd className="inline"><Link href={`/bien-tap#${a.author.slug}`}>{a.author.displayName}</Link></dd></div>
            )}
            <div><dt className="inline">Xuất bản </dt><dd className="inline"><time dateTime={a.publishedAt}>{vnDate(a.publishedAt)}</time></dd></div>
            {vnDate(a.updatedAt) !== vnDate(a.publishedAt) && (
              <div><dt className="inline">Cập nhật </dt><dd className="inline"><time dateTime={a.updatedAt}>{vnDate(a.updatedAt)}</time></dd></div>
            )}
          </dl>
        </header>

        {commercial && <div className="mt-6"><Disclosure/></div>}

        {toc.length >= 3 && (
          <nav aria-label="Mục lục" className="mt-6 rounded-lg border border-line p-4 font-sans">
            <p className="font-semibold">Trong bài này</p>
            <ol className="mt-2 grid list-decimal gap-1 pl-5 text-[0.9375rem]">
              {toc.map(h => <li key={h.blockId}><a href={`#${h.blockId}`}>{h.text as string}</a></li>)}
            </ol>
          </nav>
        )}

        <div className="prose-read mt-8">
          <Blocks blocks={a.blocks} now={now}/>
        </div>

        {a.related.length > 0 && <div className="mt-14"><ArticleList items={a.related} heading="Đọc thêm"/></div>}
      </div>
    </article>
  );
}

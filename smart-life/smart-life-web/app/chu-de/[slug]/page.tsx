import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {ArticleList, Breadcrumb, JsonLd} from '@/components/Chrome';
import {api} from '@/lib/api';
import {breadcrumbJsonLd, canonical} from '@/lib/seo';

type Props = {params: Promise<{slug: string}>; searchParams: Promise<{trang?: string}>};

/** Page 1 is "/chu-de/x", page n is "?trang=n": each page is self-canonical (spec §10.3). */
async function load({params, searchParams}: Props) {
  const n = Number((await searchParams).trang ?? '1');
  const page = Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
  const data = await api.category((await params).slug, page - 1);
  if (page > 1 && data.articles.length === 0) notFound();
  return {page, data};
}

const pathOf = (slug: string, page: number) => `/chu-de/${slug}${page > 1 ? `?trang=${page}` : ''}`;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const {page, data} = await load(props);
  return {
    title: page > 1 ? `${data.name}, trang ${page}` : data.name,
    description: data.intro ?? undefined,
    alternates: {canonical: canonical(pathOf(data.slug, page))},
    robots: data.indexable ? undefined : {index: false, follow: true} // hubs index from 3 published articles
  };
}

export default async function CategoryPage(props: Props) {
  const {page, data} = await load(props);
  const more = data.articles.length === data.size;
  return (
    <div className="wrap py-6 sm:py-10">
      {data.breadcrumb.length > 1 && <JsonLd data={breadcrumbJsonLd(data.breadcrumb)}/>}
      <div className="max-w-3xl">
        <Breadcrumb crumbs={data.breadcrumb}/>
        <h1 className="mt-4 font-sans text-[1.875rem] font-bold leading-tight tracking-tight sm:text-4xl">{data.name}</h1>
        {data.intro && <p className="measure mt-3 font-serif text-lg text-muted">{data.intro}</p>}
        {data.children.length > 0 && (
          <nav aria-label="Chủ đề con" className="mt-6 font-sans">
            <ul className="flex flex-wrap gap-2">
              {data.children.map(c => (
                <li key={c.slug}>
                  <Link href={`/chu-de/${c.slug}`} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-ink no-underline hover:border-brand hover:bg-brand-soft">{c.name}</Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="mt-8">
          {data.articles.length > 0
            ? <ArticleList items={data.articles} heading={page > 1 ? `Bài viết, trang ${page}` : 'Bài viết'}/>
            : <p className="font-sans text-muted">Chủ đề này chưa có bài viết. <Link href="/">Xem các chủ đề khác</Link></p>}
        </div>
        {(page > 1 || more) && (
          <nav aria-label="Phân trang" className="mt-6 flex justify-between font-sans">
            {page > 1 ? <Link href={pathOf(data.slug, page - 1)} rel="prev">Trang trước</Link> : <span/>}
            {more && <Link href={pathOf(data.slug, page + 1)} rel="next">Trang sau</Link>}
          </nav>
        )}
      </div>
    </div>
  );
}

import Link from 'next/link';
import {connection} from 'next/server';
import {ArticleList, JsonLd} from '@/components/Chrome';
import {api} from '@/lib/api';
import {canonical, organizationJsonLd} from '@/lib/seo';
import {site} from '@/lib/site';

export const metadata = {alternates: {canonical: canonical('/')}};

/** Rendered per request (so `next build` never needs the API); the data itself is cached 600 s under `sl:home`. */
export default async function Home() {
  await connection();
  const home = await api.home();
  return (
    <div className="wrap py-8 sm:py-12">
      <JsonLd data={organizationJsonLd()}/>
      <section aria-labelledby="hero" className="font-sans">
        <h1 id="hero" className="max-w-3xl text-[2rem] font-bold leading-[1.15] tracking-tight sm:text-5xl">Bạn đang cần chọn gì?</h1>
        <p className="measure mt-3 text-lg text-muted">{site.tagline}. Mỗi gợi ý ghi rõ hợp với ai và điều cần lưu ý trước khi mua.</p>
        {home.categories.length > 0 && (
          <ul className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {home.categories.map(c => (
              <li key={c.slug}>
                <Link href={`/chu-de/${c.slug}`}
                      className="flex min-h-14 items-center rounded-lg border border-line px-4 py-3 text-lg font-semibold text-ink no-underline hover:border-brand hover:bg-brand-soft">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <ArticleList items={home.latest} heading="Bài mới"/>
        {home.collections.length > 0 && (
          <section aria-labelledby="bst" className="font-sans">
            <h2 id="bst" className="mb-3 text-xl font-bold">Bộ sưu tập</h2>
            <ul className="grid gap-2">
              {home.collections.map(c => (
                <li key={c.slug}><Link href={`/bo-suu-tap/${c.slug}`} className="link-quiet font-semibold">{c.title}</Link></li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {home.categories.length === 0 && home.latest.length === 0 && (
        <p className="mt-8 font-sans text-muted">Chưa có bài viết nào được xuất bản.</p>
      )}
    </div>
  );
}

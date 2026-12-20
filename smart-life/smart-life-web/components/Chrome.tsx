import Link from 'next/link';
import type {ArticleSummary, Crumb} from '@/lib/api';
import {vnDate} from '@/lib/format';
import {jsonLd} from '@/lib/seo';
import {site} from '@/lib/site';
import {SearchBox} from './SearchBox';

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-white">
      <div className="wrap flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2">
        <Link href="/" className="font-sans text-lg font-bold tracking-tight text-brand-deep no-underline">{site.name}</Link>
        <nav aria-label="Điều hướng chính" className="font-sans text-[0.9375rem]">
          <ul className="flex gap-5">
            <li><Link href="/" className="link-quiet">Trang chủ</Link></li>
            <li><Link href="/bien-tap" className="link-quiet">Đội biên tập</Link></li>
            <li><Link href="/tiep-thi-lien-ket" className="link-quiet">Cách chúng tôi kiếm tiền</Link></li>
          </ul>
        </nav>
        <SearchBox className="order-last w-full pb-1 sm:order-none sm:w-80 sm:pb-0"/>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const links = [
    ['/gioi-thieu', 'Giới thiệu'], ['/bien-tap', 'Đội biên tập'], ['/tiep-thi-lien-ket', 'Tiếp thị liên kết'],
    ['/quyen-rieng-tu', 'Quyền riêng tư'], ['/lien-he', 'Liên hệ']
  ];
  return (
    <footer className="mt-16 border-t border-line bg-canvas font-sans text-sm text-muted">
      <div className="wrap grid gap-4 py-8">
        <nav aria-label="Thông tin">
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {links.map(([href, label]) => <li key={href}><Link href={href} className="link-quiet">{label}</Link></li>)}
          </ul>
        </nav>
        <p className="measure">{site.disclosure}</p>
      </div>
    </footer>
  );
}

export function Breadcrumb({crumbs}: {crumbs: Crumb[]}) {
  if (crumbs.length < 2) return null;
  return (
    <nav aria-label="Đường dẫn" className="font-sans text-sm text-muted">
      <ol className="flex flex-wrap gap-x-1.5">
        {crumbs.map((c, n) => (
          <li key={c.path} className="flex gap-x-1.5">
            {n > 0 && <span aria-hidden="true">/</span>}
            {n === crumbs.length - 1 ? <span aria-current="page">{c.name}</span> : <Link href={c.path} className="link-quiet">{c.name}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Articles as a reading list, not cards: title, one-line summary, date. */
export function ArticleList({items, heading}: {items: ArticleSummary[]; heading?: string}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={heading} className="font-sans">
      {heading && <h2 className="mb-3 text-xl font-bold">{heading}</h2>}
      <ul className="divide-y divide-line border-y border-line">
        {items.map(a => (
          <li key={a.slug} className="py-4">
            <Link href={`/bai-viet/${a.slug}`} className="link-quiet text-lg font-semibold leading-snug">{a.title}</Link>
            {a.summary && <p className="mt-1 font-serif text-muted">{a.summary}</p>}
            <p className="mt-1 text-sm text-muted"><time dateTime={a.publishedAt}>{vnDate(a.publishedAt)}</time></p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Stands before the first commercial link on every page that carries one (spec §3.2, §13.9). */
export function Disclosure() {
  return (
    <aside aria-label="Công khai tiếp thị liên kết" className="rounded-lg border border-line bg-canvas px-4 py-3 font-sans text-[0.9375rem] text-ink" data-testid="disclosure">
      {site.disclosure} <Link href="/tiep-thi-lien-ket">Tìm hiểu thêm</Link>
    </aside>
  );
}

export function JsonLd({data}: {data: unknown}) {
  // jsonLd() escapes "<", so no string in the data can close this script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLd(data)}}/>;
}

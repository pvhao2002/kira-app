import type {Metadata} from 'next';
import Link from 'next/link';
import {ArticleList, Breadcrumb, Disclosure, JsonLd} from '@/components/Chrome';
import {Picture} from '@/components/Picture';
import {PriceBox} from '@/components/PriceBox';
import {api} from '@/lib/api';
import {breadcrumbJsonLd, canonical, productJsonLd} from '@/lib/seo';

/** Prices and links expire: read the API on every request (spec §10.1). */
export const dynamic = 'force-dynamic';

type Props = {params: Promise<{slug: string}>; searchParams: Promise<{'bien-the'?: string}>};

async function load({params, searchParams}: Props) {
  const variant = (await searchParams)['bien-the'];
  return api.product((await params).slug, typeof variant === 'string' ? variant : undefined);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const p = await load(props);
  return {
    title: p.seo.title,
    description: p.seo.description,
    alternates: {canonical: canonical(p.seo.canonicalPath)}, // variants share the product's canonical
    robots: p.indexable ? undefined : {index: false, follow: true} // thin pages stay out (spec §10.3)
  };
}

export default async function ProductPage(props: Props) {
  const p = await load(props);
  const offer = p.ctaMode !== 'NONE' && p.affiliateUrl ? p.affiliateUrl : null;
  const product = productJsonLd(p);
  return (
    <div className="wrap py-6 sm:py-10">
      {product && <JsonLd data={product}/>}
      {p.breadcrumb.length > 1 && <JsonLd data={breadcrumbJsonLd(p.breadcrumb)}/>}
      <Breadcrumb crumbs={p.breadcrumb}/>
      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <Picture image={p.image} sizes="(min-width: 1024px) 416px, 100vw" priority className="rounded-xl border border-line" ratio="1 / 1"/>
        <div className="font-sans">
          <h1 className="text-[1.875rem] font-bold leading-tight tracking-tight sm:text-4xl">{p.name}</h1>
          {(p.brand || p.modelCode) && (
            <p className="mt-2 text-muted">{[p.brand, p.modelCode && `mã ${p.modelCode}`].filter(Boolean).join(', ')}</p>
          )}

          {p.variants.length > 1 && (
            <nav aria-label="Phiên bản" className="mt-5">
              <p className="mb-2 text-sm font-semibold">Phiên bản</p>
              <ul className="flex flex-wrap gap-2">
                {p.variants.map(v => {
                  const current = v.id === p.selectedVariantId;
                  return (
                    <li key={v.id}>
                      <Link href={`/san-pham/${p.slug}?bien-the=${encodeURIComponent(v.code)}`} aria-current={current ? 'true' : undefined}
                            className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-[0.9375rem] no-underline ${current ? 'border-brand bg-brand-soft font-semibold text-brand-deep' : 'border-line text-ink hover:border-brand'}`}>
                        {v.label ?? v.code}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}

          <div className="mt-6 rounded-xl border border-line p-4" data-testid="price-box">
            <PriceBox price={p}/>
            {offer ? (
              <>
                <p className="mt-3 text-sm text-muted">Giá và tồn kho có thể đổi trên sàn. Kiểm tra lại trước khi thanh toán.</p>
                <div className="mt-3"><Disclosure/></div>
                <a href={offer} rel="sponsored nofollow noopener" target="_blank" className="btn-cta mt-4 w-full sm:w-auto">
                  Xem giá trên Shopee<span className="sr-only"> (mở tab mới)</span>
                </a>
              </>
            ) : (
              <p className="mt-3 text-[0.9375rem] text-muted">Tạm hết hàng ở nơi bán đã kiểm. Chúng tôi sẽ cập nhật khi có lại.</p>
            )}
          </div>

          {p.description && <div className="prose-read mt-8"><p>{p.description}</p></div>}
          {p.limitations && (
            <section aria-labelledby="luu-y" className="mt-6 rounded-lg bg-warn-soft px-4 py-3">
              <h2 id="luu-y" className="font-semibold text-warn">Cần lưu ý</h2>
              <p className="mt-1 font-serif leading-relaxed">{p.limitations}</p>
            </section>
          )}
          <Spec variant={p.variants.find(v => v.id === p.selectedVariantId) ?? p.variants[0]}/>
        </div>
      </div>
      {p.articles.length > 0 && <div className="mt-14 max-w-3xl"><ArticleList items={p.articles} heading="Bài viết nhắc tới sản phẩm này"/></div>}
    </div>
  );
}

function Spec({variant}: {variant?: {spec: Record<string, unknown> | null}}) {
  const rows = Object.entries(variant?.spec ?? {}).filter(([, v]) => v != null && typeof v !== 'object');
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="thong-so" className="mt-8">
      <h2 id="thong-so" className="text-xl font-bold">Thông số</h2>
      <dl className="mt-3 divide-y divide-line border-y border-line text-[0.9375rem]">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[minmax(0,10rem)_1fr] gap-3 py-2">
            <dt className="text-muted">{k}</dt><dd>{String(v)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

import type {Metadata} from 'next';
import {Disclosure} from '@/components/Chrome';
import {ProductCard} from '@/components/ProductCard';
import {api} from '@/lib/api';
import {canonical} from '@/lib/seo';

export const revalidate = 3600;
export const generateStaticParams = async () => [];

type Props = {params: Promise<{slug: string}>};

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const c = await api.collection((await params).slug);
  return {title: c.title, description: c.intro ?? undefined, alternates: {canonical: canonical(`/bo-suu-tap/${c.slug}`)}};
}

export default async function CollectionPage({params}: Props) {
  const c = await api.collection((await params).slug);
  const now = new Date();
  return (
    <div className="wrap py-6 sm:py-10">
      <div className="max-w-3xl">
        <h1 className="font-sans text-[1.875rem] font-bold leading-tight tracking-tight sm:text-4xl">{c.title}</h1>
        {c.intro && <p className="measure mt-3 font-serif text-lg text-muted">{c.intro}</p>}
        {c.items.length > 0 && <div className="mt-6"><Disclosure/></div>}
        <ol className="mt-8 grid gap-5">
          {c.items.map(i => <li key={i.rank}><ProductCard card={i.card} now={now} rank={i.rank}/></li>)}
        </ol>
        {c.items.length === 0 && <p className="mt-6 font-sans text-muted">Bộ sưu tập đang được cập nhật.</p>}
      </div>
    </div>
  );
}

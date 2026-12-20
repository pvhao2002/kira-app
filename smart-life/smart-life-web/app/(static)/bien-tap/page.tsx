import {connection} from 'next/server';
import {api} from '@/lib/api';
import {StaticPage, staticMeta} from '../StaticPage';

export const metadata = staticMeta('Đội biên tập', '/bien-tap', 'Những người viết và duyệt các bài hướng dẫn.');

/** Each author has an anchor; articles link their byline here (spec §3.1). */
export default async function Editors() {
  await connection(); // per request (the build needs no API); the authors read stays in the data cache
  const authors = await api.authors();
  return (
    <StaticPage title="Đội biên tập">
      <p>Mỗi bài được một người viết và một người khác duyệt trước khi xuất bản.</p>
      {authors.map(a => (
        <section key={a.slug} id={a.slug} aria-labelledby={`tg-${a.slug}`} className="scroll-mt-20">
          <h2 id={`tg-${a.slug}`}>{a.displayName}</h2>
          {a.bio && <p>{a.bio}</p>}
        </section>
      ))}
    </StaticPage>
  );
}

import Link from 'next/link';
import type {Block, Card, Image} from '@/lib/api';
import {Picture} from '../Picture';
import {ProductCard} from '../ProductCard';
import {isAffiliate, safeHref} from './safe-href';
import {VideoFacade} from './VideoFacade';

type Inline = {text: string; marks?: string[] | null; href?: string | null};

function Inlines({items}: {items: Inline[]}) {
  return items.map((i, n) => {
    let node: React.ReactNode = i.text;
    if (i.marks?.includes('italic')) node = <em>{node}</em>;
    if (i.marks?.includes('bold')) node = <strong>{node}</strong>;
    const href = safeHref(i.href);
    if (href) {
      const rel = isAffiliate(href) ? 'sponsored nofollow noopener' : 'noopener';
      node = href.startsWith('http') ? <a href={href} rel={rel} target="_blank">{node}</a> : <a href={href}>{node}</a>;
    }
    return <span key={n}>{node}</span>;
  });
}

/** One article block. Unknown types render nothing: a newer API never breaks an older page. */
function BlockView({b, now}: {b: Block; now: Date}) {
  switch (b.type) {
    case 'paragraph':
      return <p><Inlines items={b.inlines as Inline[]}/></p>;
    case 'heading': {
      const Tag = (`h${Math.min(4, Math.max(2, Number(b.level)))}`) as 'h2' | 'h3' | 'h4';
      return <Tag id={b.blockId} className="scroll-mt-20">{b.text as string}</Tag>;
    }
    case 'list': {
      const items = (b.items as string[]).map((t, n) => <li key={n}>{t}</li>);
      return b.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case 'table':
      return (
        <div className="not-prose overflow-x-auto rounded-lg border border-line font-sans text-[0.9375rem]">
          <table className="w-full border-collapse">
            {b.caption ? <caption className="px-3 py-2 text-left text-sm text-muted">{b.caption as string}</caption> : null}
            <thead className="bg-canvas">
              <tr>{(b.header as string[]).map((h, n) => <th key={n} scope="col" className="px-3 py-2 text-left font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {(b.rows as string[][]).map((r, n) => (
                <tr key={n} className="border-t border-line">{r.map((c, m) => <td key={m} className="px-3 py-2 align-top">{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'image':
      return (
        <figure className="not-prose">
          <Picture image={b.image as Image} sizes="(min-width: 720px) 672px, 100vw" className="rounded-lg"/>
          {b.caption ? <figcaption className="mt-2 font-sans text-sm text-muted">{b.caption as string}</figcaption> : null}
        </figure>
      );
    case 'video':
      return <div className="not-prose"><VideoFacade videoId={b.videoId as string} title={b.title as string}/></div>;
    case 'faq':
      return (
        <div className="not-prose divide-y divide-line rounded-lg border border-line font-sans">
          {(b.items as {question: string; answer: string}[]).map((q, n) => (
            <details key={n} className="group px-4 py-3">
              <summary className="cursor-pointer font-semibold">{q.question}</summary>
              <p className="mt-2 font-serif leading-relaxed">{q.answer}</p>
            </details>
          ))}
        </div>
      );
    case 'citation': {
      const href = safeHref(b.url);
      return (
        <p className="border-l-4 border-line pl-4 font-sans text-[0.9375rem] text-muted">
          Nguồn: {href ? <a href={href} rel="noopener" target="_blank">{b.source as string}</a> : (b.source as string)}
          {b.note ? <> — {b.note as string}</> : null}
        </p>
      );
    }
    case 'checklist':
      return (
        <div className="not-prose rounded-lg border border-line p-4 font-sans">
          {b.title ? <p className="mb-2 font-semibold">{b.title as string}</p> : null}
          <ul className="grid gap-1.5">
            {(b.items as string[]).map((t, n) => (
              <li key={n} className="flex gap-2"><span aria-hidden="true" className="text-brand-strong">✓</span><span>{t}</span></li>
            ))}
          </ul>
        </div>
      );
    case 'product':
      return <ProductCard card={b.card as Card} now={now}/>;
    case 'collection':
      return (
        <p className="not-prose rounded-lg border border-line p-4 font-sans">
          <Link href={`/bo-suu-tap/${b.slug as string}`} className="font-semibold">{b.title as string}</Link>
          {b.note ? <span className="mt-1 block text-[0.9375rem] text-muted">{b.note as string}</span> : null}
        </p>
      );
    default:
      return null;
  }
}

/** True when the blocks carry a commercial link, so the page must show the disclosure first. */
export function hasCommercial(blocks: Block[]): boolean {
  return blocks.some(b => b.type === 'product' || b.type === 'collection' || (b.type === 'paragraph'
    && (b.inlines as Inline[]).some(i => typeof i.href === 'string' && isAffiliate(i.href))));
}

export function Blocks({blocks, now}: {blocks: Block[]; now: Date}) {
  return blocks.map(b => <BlockView key={b.blockId} b={b} now={now}/>);
}

/** The API's block shapes (`editorial/blocks/Block.java`). Anything else is refused there with BLOCKS_INVALID. */
export interface Inline {text: string; marks?: ('bold' | 'italic')[] | null; href?: string | null;}
export interface Qa {question: string; answer: string;}

export type Block =
  | {type: 'paragraph'; blockId: string; inlines: Inline[]}
  | {type: 'heading'; blockId: string; level: number; text: string}
  | {type: 'list'; blockId: string; ordered: boolean; items: string[]}
  | {type: 'table'; blockId: string; caption?: string | null; header: string[]; rows: string[][]}
  | {type: 'image'; blockId: string; mediaId: number; alt: string; caption?: string | null}
  | {type: 'video'; blockId: string; provider: 'youtube'; videoId: string; title: string}
  | {type: 'faq'; blockId: string; items: Qa[]}
  | {type: 'citation'; blockId: string; source: string; url?: string | null; note?: string | null}
  | {type: 'product'; blockId: string; productId: number; variantId?: number | null; selection: 'BEST_ELIGIBLE' | 'LOCKED'; note?: string | null}
  | {type: 'collection'; blockId: string; collectionId: number; note?: string | null}
  | {type: 'checklist'; blockId: string; title?: string | null; items: string[]};

export type BlockType = Block['type'];

export const BLOCK_TYPES: {type: BlockType; label: string}[] = [
  {type: 'paragraph', label: 'Đoạn văn'},
  {type: 'heading', label: 'Tiêu đề mục'},
  {type: 'list', label: 'Danh sách'},
  {type: 'table', label: 'Bảng'},
  {type: 'image', label: 'Ảnh'},
  {type: 'video', label: 'Video YouTube'},
  {type: 'faq', label: 'Hỏi đáp'},
  {type: 'citation', label: 'Trích nguồn'},
  {type: 'product', label: 'Sản phẩm'},
  {type: 'collection', label: 'Bộ sưu tập'},
  {type: 'checklist', label: 'Checklist'}
];

export function blockLabel(type: string): string {
  return BLOCK_TYPES.find(t => t.type === type)?.label ?? type;
}

/** A new id matching `^[a-z0-9][a-z0-9-]{0,63}$`. Ids never change afterwards: placements are keyed by them. */
export function newBlockId(type: BlockType): string {
  return `${type}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyBlock(type: BlockType): Block {
  const blockId = newBlockId(type);
  switch (type) {
    case 'paragraph': return {type, blockId, inlines: [{text: ''}]};
    case 'heading': return {type, blockId, level: 2, text: ''};
    case 'list': return {type, blockId, ordered: false, items: []};
    case 'table': return {type, blockId, caption: null, header: [], rows: []};
    case 'image': return {type, blockId, mediaId: 0, alt: '', caption: null};
    case 'video': return {type, blockId, provider: 'youtube', videoId: '', title: ''};
    case 'faq': return {type, blockId, items: [{question: '', answer: ''}]};
    case 'citation': return {type, blockId, source: '', url: null, note: null};
    case 'product': return {type, blockId, productId: 0, variantId: null, selection: 'BEST_ELIGIBLE', note: null};
    case 'collection': return {type, blockId, collectionId: 0, note: null};
    case 'checklist': return {type, blockId, title: null, items: []};
  }
}

/** One item per non-empty line. */
export function lines(text: string): string[] {
  return text.split('\n').map(l => l.trim()).filter(Boolean);
}

// ponytail: table cells are typed as `a | b | c` lines, so a cell cannot contain "|"; a grid editor if that bites.
export function tableText(header: string[], rows: string[][]): string {
  return [header, ...rows].map(r => r.join(' | ')).join('\n');
}

export function parseTable(text: string): {header: string[]; rows: string[][]} {
  const [header = [], ...rows] = lines(text).map(l => l.split('|').map(c => c.trim()));
  return {header, rows};
}

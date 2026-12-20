import {ChangeDetectionStrategy, Component, input, model, signal} from '@angular/core';
import {Block, BLOCK_TYPES, BlockType, blockLabel, emptyBlock, Inline, lines, parseTable, Qa, tableText} from './blocks';

/**
 * The article body as an ordered list of typed blocks, one form per type. Lists and tables are typed one item per
 * line and parsed on blur, so a half-typed line is never rewritten under the cursor.
 */
@Component({
  selector: 'app-block-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './block-editor.html'
})
export class BlockEditor {
  readonly blocks = model.required<Block[]>();
  /** Field errors from a 422, keyed like the API's `blocks[2].alt`. */
  readonly errors = input<Record<string, string>>({});

  protected readonly types = BLOCK_TYPES;
  protected readonly label = blockLabel;
  protected readonly lines = lines;
  protected readonly tableText = tableText;
  protected readonly newType = signal<BlockType>('paragraph');

  protected add(): void {
    this.blocks.update(bs => [...bs, emptyBlock(this.newType())]);
  }

  protected move(i: number, by: -1 | 1): void {
    this.blocks.update(bs => {
      const next = [...bs];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  }

  protected remove(i: number): void {
    this.blocks.update(bs => bs.filter((_, j) => j !== i));
  }

  /** Merges changes into block i; the caller knows the block's type. */
  protected patch(i: number, changes: object): void {
    this.blocks.update(bs => bs.map((b, j) => j === i ? {...b, ...changes} as Block : b));
  }

  protected table(i: number, text: string): void {
    this.patch(i, parseTable(text));
  }

  protected inline(i: number, inlines: Inline[], k: number, changes: Partial<Inline>): void {
    this.patch(i, {inlines: inlines.map((x, j) => j === k ? {...x, ...changes} : x)});
  }

  protected toggleMark(i: number, inlines: Inline[], k: number, mark: 'bold' | 'italic'): void {
    const marks = inlines[k].marks ?? [];
    this.inline(i, inlines, k, {marks: marks.includes(mark) ? marks.filter(m => m !== mark) : [...marks, mark]});
  }

  protected setQa(i: number, items: Qa[], k: number, changes: Partial<Qa>): void {
    this.patch(i, {items: items.map((x, j) => j === k ? {...x, ...changes} : x)});
  }

  protected without<T>(items: T[], k: number): T[] {
    return items.filter((_, j) => j !== k);
  }

  protected error(i: number, field: string): string {
    return this.errors()[`blocks[${i}].${field}`] ?? '';
  }

  /** Errors on the block as a whole or on fields without their own input. */
  protected blockErrors(i: number): string[] {
    const prefix = `blocks[${i}]`;
    return Object.entries(this.errors()).filter(([k]) => k === prefix || k.startsWith(prefix + '.')).map(([, v]) => v);
  }

  protected num(value: string): number | null {
    return value.trim() === '' ? null : Number(value);
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}

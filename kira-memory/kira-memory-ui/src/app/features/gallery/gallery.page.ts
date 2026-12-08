import {ScrollingModule} from '@angular/cdk/scrolling';
import {Component, computed, DestroyRef, ElementRef, HostListener, inject, signal, viewChild} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router, RouterLink} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {Api, errorMessage, Filter, Group, Media} from '../../core/api';
import {AuthStore} from '../../core/auth';
import {Confirm} from '../../shared/confirm';
import {CycleCard} from './cycle-card';
import {LoveDays} from './love-days';
import {MediaViewer} from './media-viewer';
import {appendPage, refold, toggleIds} from './similar';
import {SimilarDialog, SimilarResult} from './similar-dialog';
import {monthRows} from './timeline';
import {UploadDialog} from './upload-dialog';

const GAP = 18;
/** The band above each row where a month's first row shows its name. */
const MONTH_BAND = 30;
const PAGE = 60;
/** Ids per delete request: each Hugging Face delete is its own commit, and Cloudflare cuts requests at 100 s. */
const DELETE_BATCH = 20;

interface Notice {
  text: string;
  undo?: () => void;
}

@Component({
  selector: 'app-gallery-page',
  imports: [ScrollingModule, FormsModule, RouterLink, MediaViewer, UploadDialog, LoveDays, CycleCard, SimilarDialog],
  templateUrl: './gallery.page.html',
  styleUrl: './gallery.page.css'
})
export class GalleryPage {
  private api = inject(Api);
  private router = inject(Router);
  protected auth = inject(AuthStore);
  private confirm = inject(Confirm);

  protected groups = signal<Group[]>([]);
  protected filter = signal<Filter>('all');
  protected items = signal<Media[]>([]);
  private cursor: string | null = null;
  protected done = signal(false);
  protected loading = signal(false);
  protected error = signal('');
  private generation = 0;

  protected width = signal(0);
  protected cols = computed(() => {
    const w = this.width();
    return w < 560 ? 2 : w < 900 ? 3 : w < 1280 ? 4 : 5;
  });
  protected tileWidth = computed(() => Math.max(100, (this.width() - GAP * (this.cols() - 1)) / this.cols()));
  /** Square photo inside an 8px frame, plus a 58px strip for caption and date, and the month band above. */
  protected rowHeight = computed(() => Math.round(this.tileWidth() + 50 + GAP + MONTH_BAND));
  protected rows = computed(() => monthRows(this.items(), this.cols()));

  protected activeGroup = computed(() => {
    const f = this.filter();
    return typeof f === 'number' ? this.groups().find(g => g.id === f) ?? null : null;
  });

  /** "12/03 – 24/11/2026" for an album once all of it is loaded (newest first, so the last is the oldest). */
  protected span = computed(() => {
    const list = this.items();
    if (!this.activeGroup() || !this.done() || !list.length) return '';
    const from = this.day(list[list.length - 1].takenAt), to = this.day(list[0].takenAt);
    if (from === to) return to;
    return from.slice(6) === to.slice(6) ? `${from.slice(0, 5)} – ${to}` : `${from} – ${to}`;
  });

  protected viewing = signal<number | null>(null);
  /** "Ngày này năm xưa": photos from today's date in earlier years, and the one open from that strip. */
  protected memories = signal<Media[]>([]);
  protected memoryViewing = signal<number | null>(null);
  /** The folded tile whose look-alikes are shown in the popup. */
  protected similarOpen = signal<Media | null>(null);
  protected uploading = signal(false);
  /** Files dropped on the page, handed to the upload dialog. */
  protected dropped = signal<File[]>([]);
  protected dragging = signal(false);
  private dragDepth = 0;
  protected deleting = signal('');
  protected selecting = signal(false);
  protected selected = signal<Set<number>>(new Set());
  /** The folded tile whose members are being fetched to select them all. */
  protected pendingStack = signal<number | null>(null);
  /** The tile last picked, the start of a shift-click range. */
  private anchor: number | null = null;
  protected moveTarget: string = '';
  protected newGroupName = '';
  protected creatingGroup = signal(false);
  protected renaming = signal(false);
  protected renameValue = '';

  /** A short message at the bottom of the screen, optionally with "Hoàn tác". */
  protected notice = signal<Notice | null>(null);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  private gridEl = viewChild.required<ElementRef<HTMLElement>>('grid');

  constructor() {
    const ro = new ResizeObserver(entries => this.width.set(entries[0].contentRect.width));
    queueMicrotask(() => ro.observe(this.gridEl().nativeElement));
    inject(DestroyRef).onDestroy(() => ro.disconnect());
    this.loadGroups();
    this.reload();
    this.loadMemories();
  }

  /** A nice-to-have: if it fails, the strip just stays hidden. */
  private loadMemories() {
    this.api.onThisDay().subscribe({next: r => this.memories.set(r.items), error: () => {}});
  }

  protected loadGroups() {
    this.api.groups().subscribe(g => this.groups.set(g));
  }

  protected setFilter(f: Filter) {
    if (this.filter() === f) return;
    this.filter.set(f);
    this.renaming.set(false);
    this.reload();
  }

  protected reload() {
    this.generation++;
    this.items.set([]);
    this.cursor = null;
    this.done.set(false);
    this.loading.set(false);
    this.more();
  }

  protected more() {
    if (this.loading() || this.done()) return;
    const gen = this.generation;
    this.loading.set(true);
    this.error.set('');
    this.api.media(this.filter(), this.cursor, PAGE).subscribe({
      next: page => {
        if (gen !== this.generation) return;
        this.items.update(list => appendPage(list, page.items));
        this.cursor = page.nextCursor;
        this.done.set(!page.nextCursor);
        this.loading.set(false);
      },
      error: err => {
        if (gen !== this.generation) return;
        this.error.set(errorMessage(err, 'Không tải được kỷ niệm'));
        this.loading.set(false);
      }
    });
  }

  /** Fetch the next page when the first visible row gets within ~2 screens of the end. */
  protected onScroll(firstRow: number) {
    const perScreen = Math.ceil(window.innerHeight / this.rowHeight());
    if (firstRow + perScreen * 3 >= this.rows().length) this.more();
  }

  /** A tilt that stays with the photo wherever its row starts. */
  protected tilt(id: number) {
    return [-1.2, 0.7, -0.4, 1, -0.8, 0.5][id % 6];
  }

  protected open(m: Media, event?: MouseEvent) {
    if (this.selecting()) {
      if (event?.shiftKey && this.anchor !== null) return this.selectRange(this.anchor, m.id);
      this.anchor = m.id;
      // A folded tile stands for its whole group: move and delete act on every photo in it.
      if (m.similarCount > 1) {
        this.pendingStack.set(m.id);
        this.members(m).subscribe({
          next: page => {
            this.selected.update(s => toggleIds(s, page.items.map(x => x.id)));
            this.pendingStack.set(null);
          },
          error: err => {
            this.error.set(errorMessage(err));
            this.pendingStack.set(null);
          }
        });
      } else {
        this.selected.update(s => toggleIds(s, [m.id]));
      }
      return;
    }
    if (m.similarCount > 1) this.similarOpen.set(m);
    else this.viewing.set(this.items().findIndex(x => x.id === m.id));
  }

  protected changed(m: Media) {
    const f = this.filter();
    const old = this.items().find(x => x.id === m.id);
    const stays = f === 'all' || f === 'similar' || (f === 'ungrouped' ? m.groupId === null : m.groupId === f);
    // Edits come back with similarCount 1; the tile keeps what it stands for in this list.
    if (stays) this.items.update(list => list.map(x => (x.id === m.id ? {...m, similarCount: x.similarCount} : x)));
    else this.removeTile(old ?? m);
    if (!stays) this.viewing.set(null);
    this.loadGroups();
  }

  protected yearsAgo(iso: string) {
    const n = new Date().getFullYear() - new Date(iso).getFullYear();
    return n === 1 ? 'Năm ngoái' : `${n} năm trước`;
  }

  protected memoryChanged(m: Media) {
    this.memories.update(list => list.map(x => (x.id === m.id ? m : x)));
    this.reload();
  }

  protected memoryDeleted(id: number) {
    this.memories.update(list => list.filter(x => x.id !== id));
    this.memoryViewing.set(null);
    this.reload();
    this.loadGroups();
    this.trashed([id]);
  }

  protected deleted(id: number) {
    const old = this.items().find(x => x.id === id);
    if (old) this.removeTile(old);
    this.memories.update(list => list.filter(x => x.id !== id));
    this.viewing.set(null);
    this.loadGroups();
    this.trashed([id]);
  }

  /** Items just moved to the trash: say so, with "Hoàn tác" to bring them back. */
  private trashed(ids: number[]) {
    this.say(`Đã bỏ ${ids.length} kỷ niệm vào thùng rác`, () => this.api.restoreMedia(ids).subscribe({
      next: () => {
        this.loadGroups();
        this.reload();
        this.loadMemories();
      },
      error: err => this.error.set(errorMessage(err))
    }));
  }

  protected similarClosed(tile: Media, result: SimilarResult) {
    this.similarOpen.set(null);
    if (!result.changed) return;
    this.refoldTile(tile, result.splitOff);
    this.loadGroups();
  }

  /** A tile left the list: a folded one hands its place to the next photo of its group. */
  private removeTile(tile: Media) {
    if (tile.similarCount > 1) this.refoldTile(tile);
    else this.items.update(list => list.filter(x => x.id !== tile.id));
  }

  private refoldTile(tile: Media, splitOff: Media[] = []) {
    const gen = this.generation;
    this.members(tile).subscribe({
      next: page => {
        if (gen !== this.generation) return;
        this.items.update(list => refold(list, tile.id, page.items, splitOff, this.filter() === 'similar', this.done()));
      },
      error: () => this.reload()
    });
  }

  /** The photos a folded tile stands for in the current list, newest first. */
  private members(tile: Media) {
    // shortcut: the newest 100; page through them if a group ever grows past that.
    return this.api.media(this.filter(), null, 100, tile.similarGroup ?? undefined);
  }

  protected uploaded(summary: string) {
    this.say(summary);
    this.uploading.set(false);
    this.dropped.set([]);
    this.loadGroups();
    this.reload();
  }

  /** Shift-click: every tile between the last pick and this one is selected; a folded tile brings its whole stack. */
  private selectRange(from: number, to: number) {
    const list = this.items();
    const [a, b] = [list.findIndex(x => x.id === from), list.findIndex(x => x.id === to)].sort((x, y) => x - y);
    if (a < 0) return;
    const range = list.slice(a, b + 1);
    const add = (ids: number[]) => this.selected.update(s => new Set([...s, ...ids]));
    add(range.map(x => x.id));
    for (const tile of range.filter(x => x.similarCount > 1)) {
      this.members(tile).subscribe({next: page => add(page.items.map(x => x.id)), error: err => this.error.set(errorMessage(err))});
    }
    this.anchor = to;
  }

  protected say(text: string, undo?: () => void) {
    clearTimeout(this.noticeTimer);
    this.notice.set({text, undo});
    this.noticeTimer = setTimeout(() => this.notice.set(null), undo ? 10_000 : 5_000);
  }

  protected undo(n: Notice) {
    this.notice.set(null);
    n.undo?.();
  }

  protected toggleSelect() {
    this.selecting.update(v => !v);
    this.selected.set(new Set());
    this.anchor = null;
  }

  protected moveSelected() {
    const ids = [...this.selected()];
    if (!ids.length || this.moveTarget === '') return;
    const groupId = this.moveTarget === 'none' ? null : Number(this.moveTarget);
    this.api.moveMedia(ids, groupId).subscribe({
      next: () => {
        this.toggleSelect();
        this.loadGroups();
        this.reload();
      },
      error: err => this.error.set(errorMessage(err))
    });
  }

  protected async deleteSelected() {
    const ids = [...this.selected()];
    if (!ids.length) return;
    this.error.set('');
    let done = 0;
    try {
      for (; done < ids.length; done += DELETE_BATCH) {
        this.deleting.set(`Đang xoá ${done}/${ids.length}…`);
        await firstValueFrom(this.api.deleteMany(ids.slice(done, done + DELETE_BATCH)));
      }
      this.toggleSelect();
      this.trashed(ids);
    } catch (err) {
      // Batches before the failed one are gone; the rest stay picked so "Xoá" can be pressed again.
      const left = ids.length - done;
      this.selected.set(new Set(ids.slice(done)));
      this.error.set(`Còn ${left} kỷ niệm chưa xoá được (${errorMessage(err, 'lỗi lưu trữ')}). Bấm Xoá để thử lại.`);
    }
    this.deleting.set('');
    this.loadGroups();
    this.reload();
  }

  // Dropping files anywhere on the page opens the upload dialog with them (admin). Files dropped where they are not
  // taken never make the browser leave the page.
  private hasFiles(e: DragEvent) {
    return !!e.dataTransfer?.types.includes('Files');
  }

  private canDrop() {
    return this.auth.isAdmin() && !this.uploading();
  }

  @HostListener('window:dragenter', ['$event'])
  protected dragEnter(e: DragEvent) {
    if (!this.hasFiles(e) || !this.canDrop()) return;
    this.dragDepth++;
    this.dragging.set(true);
  }

  @HostListener('window:dragleave', ['$event'])
  protected dragLeave(e: DragEvent) {
    if (!this.hasFiles(e) || !this.dragging()) return;
    if (--this.dragDepth <= 0) this.endDrag();
  }

  @HostListener('window:dragover', ['$event'])
  protected dragOver(e: DragEvent) {
    if (!this.hasFiles(e)) return;
    // Already taken by the upload dialog's own drop area.
    const taken = e.defaultPrevented;
    e.preventDefault();
    if (!taken && !this.canDrop() && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
  }

  @HostListener('window:drop', ['$event'])
  protected drop(e: DragEvent) {
    if (!this.hasFiles(e)) return;
    e.preventDefault();
    this.endDrag();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!this.canDrop() || !files.length) return;
    this.dropped.set(files);
    this.uploading.set(true);
  }

  private endDrag() {
    this.dragDepth = 0;
    this.dragging.set(false);
  }

  protected faded(e: Event) {
    (e.target as HTMLElement).classList.add('in');
  }

  protected createGroup() {
    const name = this.newGroupName.trim();
    if (!name) return;
    this.api.createGroup(name, false).subscribe({
      next: g => {
        this.newGroupName = '';
        this.creatingGroup.set(false);
        this.loadGroups();
        this.setFilter(g.id);
      },
      error: err => this.error.set(errorMessage(err))
    });
  }

  protected togglePin(g: Group) {
    this.api.updateGroup(g.id, g.name, !g.pinned).subscribe({next: () => this.loadGroups(), error: err => this.error.set(errorMessage(err))});
  }

  protected rename(g: Group) {
    const name = this.renameValue.trim();
    if (!name) return;
    this.api.updateGroup(g.id, name, g.pinned).subscribe({
      next: () => {
        this.renaming.set(false);
        this.loadGroups();
      },
      error: err => this.error.set(errorMessage(err))
    });
  }

  protected async deleteGroup(g: Group) {
    const yes = await this.confirm.ask({title: `Xoá nhóm "${g.name}"?`, detail: `${g.count} kỷ niệm trong nhóm vẫn được giữ, chỉ không còn thuộc nhóm nào.`,
      thumbs: g.coverUrl ? [g.coverUrl] : [], action: 'Xoá nhóm', danger: true});
    if (!yes) return;
    this.api.deleteGroup(g.id).subscribe({
      next: () => {
        this.loadGroups();
        this.setFilter('all');
      },
      error: err => this.error.set(errorMessage(err))
    });
  }

  private dayFormat = new Intl.DateTimeFormat('vi-VN', {day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh'});
  protected day = (iso: string) => this.dayFormat.format(new Date(iso));

  protected trackRow = (_: number, row: {items: Media[]}) => row.items[0]?.id;

  protected logout() {
    this.auth.logout().subscribe(() => this.router.navigateByUrl('/dang-nhap'));
  }
}

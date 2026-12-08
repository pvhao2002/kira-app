import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../core/api.service';
import { LiveService } from '../core/live.service';
import { AiModel, Filters, PredictionRow } from '../core/models';
import { errorMessage, keepPrevious, viewState } from '../core/resource';
import { EDGE_DEF, SMALL_SAMPLE, bidiSafe, edge, fmtDateTime, implausibleEdge, kickoffIn, lineSplit, num, pct, pickText, signedPct } from '../shared/format';
import { SmallSample, StateView } from '../shared/ui';

const HOUR = 3_600_000;
/** Started up to 2h ago (still in play) to 48h ahead: what can still be bet on or watched now. */
const BACK = 2 * HOUR, AHEAD = 48 * HOUR;
const SHOWN = 15;

/**
 * The dashboard's first answer (PRODUCT.md principle 1): which pending top picks kick off soon, and is each worth it —
 * price, stated probability, derived edge and the model's settled record side by side.
 */
@Component({
  selector: 'mm-pending-slate',
  imports: [RouterLink, StateView, SmallSample],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .slate-ko { white-space: nowrap; }
    .slate-ko strong { font-weight: 600; }
    .edge-pos { font-weight: 600; color: var(--mm-ink); }
    .edge-neg { color: var(--mm-ink-2); }
    .edge-flag { margin-left: .35rem; }
    .slate-sm b { color: var(--mm-ink); font-weight: 600; }
    @media (max-width: 640px) { .dt .cell-sub.show-sm { max-width: none; } }
  `],
  template: `
    <section class="panel flush" aria-labelledby="slate-h" data-testid="pending-slate">
      <header>
        <div><h2 id="slate-h">Pending now</h2>
          <p class="sub muted-text">Top picks kicking off from 2 hours ago to 48 hours ahead, soonest first.</p></div>
        <a routerLink="/predictions" [queryParams]="{ result: 'PENDING' }">All pending picks</a>
      </header>
      @if (state() === 'error') {
        <mm-state state="error" [message]="error()" retryable (retry)="slate.reload()" />
      } @else if (state() === 'loading' && !rows().length) {
        <mm-state state="loading" [rows]="4" />
      } @else if (!rows().length) {
        <div class="empty-state"><i class="pi pi-calendar" aria-hidden="true"></i>
          <span>No pending pick kicks off in the next 48 hours.</span>
          <a routerLink="/predictions" [queryParams]="{ result: 'PENDING' }">See every pending pick</a></div>
      } @else {
        <div class="table-wrap">
          <table class="dt compact-sm" aria-label="Pending picks by kick-off" [attr.aria-busy]="slate.isLoading()">
            <thead><tr>
              <th class="hide-sm">Kick-off</th><th>Match</th><th class="hide-sm">Pick</th><th class="num">Prob.</th><th class="num">Price</th>
              <th class="num"><abbr [title]="edgeDef">Edge</abbr></th><th class="hide-sm">Model record</th>
            </tr></thead>
            <tbody>
              @for (p of rows(); track p.id) {
                @let m = model(p.modelId);
                @let e = edgeOf(p);
                <tr class="clickable" tabindex="-1" [routerLink]="['/predictions', p.id]">
                  <td class="slate-ko hide-sm" [title]="fmtDateTime(p.startTime)">
                    @if (p.matchStatus === 'LIVE') { <span class="tag tag-info">Live</span> }
                    @else { <strong>{{ kickoffIn(p.startTime, now()) }}</strong> }
                    <span class="cell-sub">{{ clock(p.startTime) }}</span>
                  </td>
                  <td>
                    <a class="truncate" [routerLink]="['/predictions', p.id]" [title]="p.homeTeam + ' – ' + p.awayTeam">{{ bidiSafe(p.homeTeam) }} – {{ bidiSafe(p.awayTeam) }}</a>
                    <span class="cell-sub">{{ bidiSafe(p.modelName) }} · {{ bidiSafe(p.league) }}</span>
                    <span class="cell-sub show-sm slate-sm"><b>{{ p.matchStatus === 'LIVE' ? 'Live' : kickoffIn(p.startTime, now()) }}</b> · {{ pickText(p.topPickMarket, p.topPick, p.topPickLine, p.topPickLineDisplay) }}</span>
                    <span class="cell-sub show-sm">{{ recordText(m) }}</span>
                  </td>
                  <td class="nowrap hide-sm" [title]="lineSplit(p.topPickMarket, p.topPickLine)">{{ pickText(p.topPickMarket, p.topPick, p.topPickLine, p.topPickLineDisplay) }}</td>
                  <td class="num">{{ pct(p.topPickProbability) }}</td>
                  <td class="num">{{ num(p.topPickPrice) }}</td>
                  <td class="num nowrap" data-testid="slate-edge">
                    <span [class.edge-pos]="e !== null && e > 0" [class.edge-neg]="e !== null && e <= 0">{{ signedPct(e) }}</span>
                    @if (implausibleEdge(e)) { <span class="tag tag-warn edge-flag" title="This edge is far above what markets usually allow. The agent's probability is the likely error.">check</span> }
                  </td>
                  <td class="hide-sm">
                    @if (m && m.wins + m.losses > 0) {
                      <span class="nowrap">{{ pct(m.winRate) }} · ROI {{ signedPct(m.roi) }}</span>
                      <span class="cell-sub">{{ m.wins + m.losses }} decided · {{ m.settledPicks }} settled <mm-small-sample [n]="m.wins + m.losses" /></span>
                    } @else if (m) { <span class="muted-text">No settled picks yet</span> }
                    @else { <span class="muted-text" title="This model is merged into another or archived, so its record is shown there.">—</span> }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>`,
})
export class PendingSlate {
  /** The dashboard's filters; league, model, provider, type and market carry over, its prediction-date range does not. */
  readonly filters = input<Filters | null>(null);
  private readonly api = inject(ApiService);
  readonly now = signal(Date.now());
  /** The kick-off window moves in 5-minute steps, so the clock ticking every minute does not refetch every minute. */
  private readonly anchor = computed(() => Math.floor(this.now() / (5 * 60_000)) * 5 * 60_000);
  readonly slate = this.api.pendingSlateResource(() => this.filters() ?? undefined,
    () => new Date(this.anchor() - BACK).toISOString(), () => new Date(this.anchor() + AHEAD).toISOString());
  private readonly models = this.api.modelsResource();
  private readonly data = keepPrevious(this.slate);
  readonly state = viewState(this.slate);
  readonly error = errorMessage(this.slate);
  /** Superseded duplicates (an agent re-sending the same pick) would show the same bet twice. */
  readonly rows = computed(() => (this.data()?.data ?? []).filter(p => p.counted).slice(0, SHOWN));
  private readonly byId = computed(() => new Map((this.models.hasValue() ? this.models.value() : []).map(m => [m.id, m])));

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    inject(LiveService).refresh.pipe(takeUntilDestroyed()).subscribe(() => this.slate.reload());
  }

  model(id: string): AiModel | undefined { return this.byId().get(id); }
  /** One line for phones, where the record column is hidden. */
  recordText(m: AiModel | undefined): string {
    if (!m) return 'No record';
    const n = m.wins + m.losses;
    return n ? `${pct(m.winRate)} · ROI ${signedPct(m.roi)} · n ${n}${n < SMALL_SAMPLE ? ' (small sample)' : ''}` : 'No settled picks yet';
  }
  edgeOf(p: PredictionRow): number | null { return edge(p.topPickProbability, p.topPickPrice); }
  clock(iso: string): string { return new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); }

  readonly edgeDef = EDGE_DEF;
  readonly pct = pct;
  readonly num = num;
  readonly signedPct = signedPct;
  readonly kickoffIn = kickoffIn;
  readonly implausibleEdge = implausibleEdge;
  readonly pickText = pickText;
  readonly lineSplit = lineSplit;
  readonly bidiSafe = bidiSafe;
  readonly fmtDateTime = fmtDateTime;
}

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ChartOptions, Scale } from 'chart.js';
import { ApiService } from '../core/api.service';
import { LiveService } from '../core/live.service';
import { Filters } from '../core/models';
import { errorMessage, safeValue, viewState } from '../core/resource';
import { FilterBar, isoDay } from '../shared/filter-bar';
import { ROI_DEF, WIN_RATE_DEF, fmtShort, humanize, lineSplit, pct, pickText, signedPct, units } from '../shared/format';
import { ChartView, RESULT_COLORS, SERIES } from '../shared/chart';
import { ResultTag, SmallSample, StateView } from '../shared/ui';
import { PendingSlate } from './pending-slate';

// Colours come from chart.ts (theme tokens). Datasets pass functions, so Chart.js re-reads them after a light/dark switch.
// ponytail: '1f' makes a series colour a ~12% fill; it assumes the --mm-series-* tokens stay 6-digit hex.
const FILL = '1f';
/** Height of a horizontal bar chart: one row per model, so many models never overlap their labels (DASH-4). */
const barsHeight = (rows: number) => Math.max(280, rows * 26 + 60);
/** Rows of the models table and bars of the predictions-by-model chart; the rest is one "more" line / bar. */
const TOP_MODELS = 8;
const GRID = {};   // grid colour comes from the chart defaults (light/dark aware)
const WITH_YEAR = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
/**
 * Every model name on the axis, cut at 18 characters (the tooltip title keeps the full name).
 * At most TOP_MODELS + 1 bars (byModelRows), so every label fits.
 */
const MODEL_TICKS = {
  autoSkip: false,
  callback(this: Scale, v: string | number) { const l = this.getLabelForValue(Number(v)); return l.length > 18 ? `${l.slice(0, 17)}…` : l; },
};

@Component({
  selector: 'mm-dashboard',
  imports: [RouterLink, ChartView, FilterBar, StateView, ResultTag, SmallSample, PendingSlate],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    a.kpi { color: inherit; text-decoration: none; transition: border-color var(--mm-t) var(--mm-ease); }
    a.kpi:hover { border-color: var(--mm-accent-ui); }
    a.kpi:focus-visible { outline: none; box-shadow: var(--mm-focus); }
    @media (max-width: 480px) { .kpi > strong { font-size: clamp(1.15rem, 5vw, 1.6rem); } }
    .chart-note { margin: .5rem 0 0; text-align: center; font-size: var(--fs-sm); color: var(--mm-ink-2); }
    .getting-started ol { margin: 0; padding-left: 1.25rem; display: grid; gap: .4rem; }
    .review-banner > summary { cursor: pointer; display: flex; gap: .5rem; align-items: center; list-style: none; min-height: 2.75rem; }
    .review-banner > summary::-webkit-details-marker { display: none; }
    .review-banner > summary::after { content: 'Show'; margin-left: auto; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    .review-banner[open] > summary::after { content: 'Hide'; }
    .review-banner[open] > summary { margin-bottom: .5rem; }
    .review-banner .table-wrap { background: var(--mm-card-solid); border-radius: 8px; border: 1px solid var(--mm-line); flex-basis: 100%; }
    .review-banner { display: block; }
    .summary { display: grid; gap: 1rem; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr)); gap: .25rem 1.5rem; margin: 0; }
    .stats > div { display: flex; flex-direction: column; gap: .1rem; min-width: 0; }
    .stats dt { color: var(--mm-ink-2); font-size: var(--fs-sm); font-weight: 500; }
    .stats dd { margin: 0; font-size: 1.6rem; font-weight: 600; line-height: 1.15; letter-spacing: -.02em; white-space: nowrap; }
    .stats dd a { color: inherit; }
    .stats .neg { color: var(--mm-loss-ink); }
    .stats .pos { color: var(--mm-win-ink); }
    .tally { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; font-size: var(--fs-sm); color: var(--mm-ink-2); }
    .tally b { color: var(--mm-ink); font-size: var(--fs-md); }
    .tally-link { display: inline-flex; align-items: center; min-height: 2.75rem; padding: 0 .75rem; border: 1px solid var(--mm-line-2); border-radius: 8px; color: var(--mm-ink); font-weight: 500; }
    .tally-link:hover { border-color: var(--mm-accent-ui); text-decoration: none; }
    .tally-link b { color: var(--mm-pending); margin-right: .3rem; }
    .defs > summary { cursor: pointer; width: fit-content; color: var(--mm-link); font-size: var(--fs-sm); font-weight: 600; }
    .defs p { margin: .4rem 0 0; max-width: 90ch; color: var(--mm-ink-2); font-size: var(--fs-sm); }
  `],
  template: `
    <div class="stack">
      <mm-filter-bar [fields]="['dates', 'league', 'model', 'type', 'market', 'count']" [initialDays]="30" (changed)="load($event)" />
      @if (review().length) {
        <!-- Operations stay one click away but out of the way of the betting decision (PRODUCT.md principle 5). -->
        <details class="alert alert-warn review-banner" data-testid="review-banner">
          <summary><i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
            <span><b>{{ review().length }} {{ review().length === 1 ? 'pick needs' : 'picks need' }} review:</b> the match result changed after settlement.</span></summary>
          <p class="review-note">They would now settle differently. Open each prediction and recalculate or override the pick.</p>
          <div class="table-wrap short">
            <table class="dt" aria-label="Picks to review">
              <thead><tr><th>Match</th><th>Pick</th><th>Stored → now</th></tr></thead>
              <tbody>
                @for (r of review(); track r.pickId) {
                  <tr class="clickable" tabindex="-1" [routerLink]="['/predictions', r.predictionId]">
                    <td><a [routerLink]="['/predictions', r.predictionId]">{{ r.homeTeam }} – {{ r.awayTeam }}</a><span class="cell-sub">{{ humanize(r.matchStatus) }}</span></td>
                    <td class="nowrap">{{ humanize(r.market) }} · {{ humanize(r.pick) }}</td>
                    <td class="nowrap"><mm-result [value]="r.currentResult" /> → <mm-result [value]="r.newResult" /></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </details>
      }
      <mm-pending-slate [filters]="range()" />
      <mm-state [state]="state()" [message]="error()" [rows]="4" retryable (retry)="dashboard.reload()" />
      @if (data(); as d) {
        @if (d.totals.totalModels === 0) {
          <!-- Models are created by the first agent call, so no model at all means a fresh install. -->
          <section class="panel getting-started" aria-label="Getting started">
            <header><h2>Get started</h2></header>
            <ol>
              <li><a routerLink="/prompts">Prompts</a>: copy the prediction prompt and give it to your AI agent. The agent sends its predictions to MatchMind by itself.</li>
              <li><a routerLink="/import">Import</a>: or paste a prediction (JSON or a screenshot) by hand.</li>
              <li><a routerLink="/settings">Settings</a>: change your password and add the people who should see the results.</li>
            </ol>
          </section>
        }
        <section class="panel summary" aria-labelledby="summary-h" data-testid="summary">
          <header><h2 id="summary-h">Track record, {{ periodLabel() }}</h2></header>
          <dl class="stats">
            <div><dt>Win rate</dt><dd>{{ pct(d.totals.winRate) }}</dd><mm-small-sample [n]="d.totals.wins + d.totals.losses" /></div>
            <div><dt>ROI</dt><dd [class]="sign(d.totals.roi)"><a routerLink="/reports" data-testid="kpi-roi" aria-label="ROI, open reports">{{ signedPct(d.totals.roi) }}</a></dd><mm-small-sample [n]="d.totals.staked" /></div>
            <div><dt>Units</dt><dd [class]="sign(d.totals.units)"><a routerLink="/reports" data-testid="kpi-units" aria-label="Units, open reports">{{ units(d.totals.units) }}</a></dd><span class="cell-sub">over {{ d.totals.staked }} staked picks</span></div>
          </dl>
          <div class="tally" data-testid="tally">
            <span><b>{{ d.totals.fullWins }}</b> won · <b>{{ d.totals.halfWins }}</b> half won · <b>{{ d.totals.fullLosses }}</b> lost · <b>{{ d.totals.halfLosses }}</b> half lost
              @if (d.totals.pushOrVoid) { · <b>{{ d.totals.pushOrVoid }}</b> push / void } · <b>{{ d.totals.settled }}</b> settled</span>
            <a class="tally-link" routerLink="/predictions" [queryParams]="pendingQuery()"><b>{{ d.totals.pending }}</b> pending</a>
            @if (d.totals.overdueMatches) {
              <a class="tally-link" routerLink="/matches" [queryParams]="overdueQuery()"><b>{{ d.totals.overdueMatches }}</b> awaiting result</a>
            }
          </div>
          <div class="form-guide">
            @if (recentLoading()) {
              <span class="muted-text" role="status">Recent form: loading…</span>
            } @else if (recentError()) {
              <span class="muted-text" role="status">Recent form unavailable. Retry in Latest predictions.</span>
            } @else if (form().length) {
              <span class="muted-text">Recent form (newest on the right)</span>
              <ol class="form-chips">
                @for (p of form(); track p.id) {
                  <li><a class="fchip" [attr.data-r]="p.settlementStatus" [routerLink]="['/predictions', p.id]"
                    [attr.aria-label]="p.homeTeam + ' – ' + p.awayTeam + ', ' + humanize(p.settlementStatus)">{{ FORM[p.settlementStatus] ?? '?' }}</a></li>
                }
              </ol>
              <span class="cell-sub">Last {{ form().length }} settled of the latest {{ recent().length }} predictions.</span>
            } @else if (recent().length) {
              <span class="muted-text">Recent outcomes: none of the latest {{ recent().length }} predictions is settled yet.</span>
            }
          </div>
          <details class="defs">
            <summary>How these are computed</summary>
            <p><b>Win rate.</b> {{ winRateDef }}</p>
            <p data-testid="roi-def"><b>Units and ROI.</b> {{ roiDef }}</p>
          </details>
        </section>
        <section class="kpis" aria-label="Volume">
          <a class="kpi" routerLink="/predictions" [queryParams]="listQuery()"><span>Predictions</span><strong>{{ d.totals.totalPredictions }}</strong>
            <span class="kpi-sub">{{ periodLabel() }}</span></a>
          <a class="kpi" routerLink="/predictions" [queryParams]="todayQuery()"><span>Predicted today</span><strong>{{ d.totals.predictionsToday }}</strong></a>
          <a class="kpi" routerLink="/matches" [queryParams]="matchesQuery()"><span>Matches</span><strong>{{ d.totals.totalMatches }}</strong>
            <span class="kpi-sub">With predictions in {{ periodLabel() }}</span></a>
          <a class="kpi" routerLink="/models"><span>Active models</span><strong>{{ d.totals.activeModels }}<small> / {{ d.totals.totalModels }}</small></strong>
            <span class="kpi-sub">{{ d.totals.activeModels }} with predictions in range, of {{ d.totals.totalModels }} known</span></a>
        </section>
        @if (d.totals.notCountedPredictions) {
          <p class="page-note">{{ d.totals.notCountedPredictions }} {{ d.totals.notCountedPredictions === 1 ? 'prediction' : 'predictions' }} not counted:
            a later prediction of the same match, model, type and minute replaces each. Choose "Count: all" to include them.</p>
        }
        <div class="dash-grid">
          <section class="panel span-4">
            <header><h2>Win rate over time</h2></header>
            @if (hasRate(d.winRateOverTime)) { <mm-chart type="line" [data]="winRateChart()" [options]="pctOptions" label="Win rate over time chart" /> }
            @else { <div class="empty-state"><i class="pi pi-chart-line" aria-hidden="true"></i><span>No settled picks in this range.</span></div> }
          </section>
          <section class="panel span-2" data-testid="results-panel">
            <header><h2>Results</h2></header>
            @if (resultChart().labels.length) { <mm-chart type="doughnut" [data]="resultChart()" [options]="doughnutOptions" label="Result distribution of settled picks chart" /> }
            @else { <div class="empty-state"><i class="pi pi-chart-pie" aria-hidden="true"></i><span>No settled picks in this range.</span></div> }
            <p class="chart-note">{{ d.totals.settled }} settled · {{ d.totals.pending }} pending</p>
          </section>
          <section class="panel flush span-2" data-testid="model-table">
            <header><h2>Models by settled picks</h2><a routerLink="/models">All models</a></header>
            @if (topModels().length) {
              <div class="table-wrap">
                <table class="dt compact-sm" aria-label="Models with the most decided picks">
                  <thead><tr><th>Model</th><th class="num">n</th><th class="num">Win rate</th><th class="num">ROI</th></tr></thead>
                  <tbody>
                    @for (m of topModels(); track m.key) {
                      <tr><td><span class="truncate" [title]="m.key">{{ m.key }}</span></td><td class="num">{{ m.wins + m.losses }}</td>
                        <td class="num">{{ pct(m.winRate) }}</td><td [class]="'num ' + sign(m.roi)">{{ signedPct(m.roi) }}</td></tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (hiddenModels()) { <p class="chart-note">{{ hiddenModels() }} more with fewer decided picks.</p> }
            } @else { <div class="empty-state"><i class="pi pi-chart-bar" aria-hidden="true"></i><span>No settled picks in this range.</span></div> }
          </section>
          <section class="panel span-2">
            <header><h2>Predictions by model</h2></header>
            @if (d.predictionsByModel.length) { <mm-chart type="bar" [style.height.px]="byModelChartHeight()" [data]="byModelChart()" [options]="byModelOptions" label="Predictions by model chart" /> }
            @else { <div class="empty-state"><i class="pi pi-chart-bar" aria-hidden="true"></i><span>No predictions in this range.</span></div> }
          </section>
          <section class="panel span-2">
            <header><h2>Picks by market</h2></header>
            @if (d.predictionsByMarket.length) { <mm-chart type="bar" [data]="byMarketChart()" [options]="marketOptions" label="Picks by market chart" /> }
            @else { <div class="empty-state"><i class="pi pi-chart-pie" aria-hidden="true"></i><span>No picks in this range.</span></div> }
          </section>
          <section class="panel span-6">
            <header><h2>Cumulative units</h2></header>
            @if (hasUnits(d.winRateOverTime)) { <mm-chart type="line" [data]="unitsChart()" [options]="unitsOptions" label="Cumulative units at stake 1 per pick chart" /> }
            @else { <div class="empty-state"><i class="pi pi-chart-line" aria-hidden="true"></i><span>No staked picks in this range.</span></div> }
          </section>
          <section class="panel flush span-6">
            <header><h2>Latest predictions</h2><a routerLink="/predictions">All predictions</a></header>
            <div class="table-wrap short">
              <table class="dt compact-sm" aria-label="Latest predictions" [attr.aria-busy]="recentBusy()">
                <thead><tr><th>Match</th><th class="hide-sm">Model</th><th>Pick</th><th>Result</th></tr></thead>
                <tbody>
                  @for (p of recent(); track p.id) {
                    <tr class="clickable" tabindex="-1" [routerLink]="['/predictions', p.id]">
                      <td><a class="truncate" [title]="p.homeTeam + ' – ' + p.awayTeam" [routerLink]="['/predictions', p.id]">{{ p.homeTeam }} – {{ p.awayTeam }}</a><span class="cell-sub">{{ when(p.predictedAt) }} · {{ humanize(p.predictionType) }}</span></td>
                      <td class="hide-sm">{{ p.modelName }}</td>
                      <td class="nowrap" data-testid="recent-pick" [title]="lineSplit(p.topPickMarket, p.topPickLine)">{{ pickText(p.topPickMarket, p.topPick, p.topPickLine, p.topPickLineDisplay) }}</td>
                      <td><mm-result [value]="p.settlementStatus" /></td>
                    </tr>
                  } @empty {
                    <tr><td colspan="4" class="empty">
                      @if (recentLoading()) { <mm-state state="loading" [rows]="3" /> }
                      @else if (recentError(); as message) { <mm-state state="error" [message]="message" retryable (retry)="retryRecent()" /> }
                      @else { <div class="empty-state"><i class="pi pi-bolt" aria-hidden="true"></i><span>No predictions in this range.</span></div> }
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>
      }
    </div>`,
})
export class DashboardPage {
  private readonly api = inject(ApiService);
  /** Filters as last applied by the filter bar; null until it reports them, so nothing loads before that. */
  readonly range = signal<Filters | null>(null);
  private readonly tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  protected readonly dashboard = this.api.dashboardResource(() => this.range() ?? undefined, this.tz);
  private readonly recentPage = this.api.recentPredictionsResource(() => this.range() ?? undefined);
  private readonly reviewItems = this.api.needsReviewResource();
  readonly state = viewState(this.dashboard);
  readonly error = errorMessage(this.dashboard);
  readonly data = safeValue(this.dashboard);
  readonly recent = computed(() => (this.recentPage.hasValue() ? this.recentPage.value().data : []));
  readonly review = safeValue(this.reviewItems, []);
  /** First load of the latest predictions: no "empty" message and no missing form guide until they arrive (DASH-3). */
  readonly recentLoading = computed(() => this.recentPage.isLoading() && !this.recentPage.hasValue());
  readonly recentBusy = this.recentPage.isLoading;
  readonly recentError = errorMessage(this.recentPage);
  /** Models with the most decided picks: a 40-row chart buries the few records that mean anything (F9). */
  readonly topModels = computed(() => [...(this.data()?.modelPerformance ?? [])].filter(m => m.wins + m.losses > 0)
    .sort((a, b) => (b.wins + b.losses) - (a.wins + a.losses)).slice(0, TOP_MODELS));
  readonly hiddenModels = computed(() => (this.data()?.modelPerformance ?? []).filter(m => m.wins + m.losses > 0).length - this.topModels().length);
  readonly byModelChartHeight = computed(() => barsHeight(this.byModelRows().length));

  constructor() {
    // A live update reloads in place: reload() keeps the current figures on screen until the new ones arrive.
    inject(LiveService).refresh.pipe(takeUntilDestroyed()).subscribe(() => { this.dashboard.reload(); this.recentPage.reload(); });
  }
  readonly pct = pct;
  readonly units = units;
  readonly roiDef = ROI_DEF;
  readonly winRateDef = WIN_RATE_DEF;
  readonly signedPct = signedPct;
  /** Sign class for figures that can be a loss: a negative ROI must not read like good news (F8). */
  sign(v: number | null | undefined): string { return v === null || v === undefined || Number(v) === 0 ? '' : Number(v) < 0 ? 'neg' : 'pos'; }
  readonly fmtShort = fmtShort;
  readonly humanize = humanize;
  readonly pickText = pickText;
  readonly lineSplit = lineSplit;
  /** Football form-guide letters; oldest first so the newest result sits on the right. */
  readonly FORM: Record<string, string> = { WIN: 'W', HALF_WIN: '½W', LOSS: 'L', HALF_LOSS: '½L', PUSH: 'P', VOID: 'V', PENDING: '–' };
  /** Settled ones among the latest predictions: a row of pending dashes says nothing about form. */
  readonly form = computed(() => this.recent().filter(p => p.settlementStatus !== 'PENDING').reverse());
  readonly hasRate = (rows: { winRate: number | null }[]) => rows.some(r => r.winRate !== null);
  readonly hasUnits = (rows: { units: number | null }[]) => rows.some(r => r.units !== null);

  retryRecent(): void { this.recentPage.reload(); }

  /** Short date and time; with the year when it is not this year (a 2036 typo must not look like today). */
  when(iso: string): string {
    return new Date(iso).getFullYear() === new Date().getFullYear() ? fmtShort(iso) : WITH_YEAR.format(new Date(iso));
  }

  /** The applied filters as list-page query params, dates as `YYYY-MM-DD` like the filter bar writes them. */
  readonly listQuery = computed(() => {
    const f = this.range() ?? {};
    return {
      from: f.from ? isoDay(new Date(f.from)) : undefined,
      to: f.to ? isoDay(new Date(new Date(f.to).getTime() - 1)) : undefined,   // `to` is an exclusive day end
      league: f.league, modelId: f.modelId, type: f.type || undefined, market: f.market || undefined,
    };
  });
  readonly todayQuery = computed(() => { const t = isoDay(new Date()); return { ...this.listQuery(), from: t, to: t }; });
  readonly pendingQuery = computed(() => ({ ...this.listQuery(), result: 'PENDING' }));
  // The matches list filters by kick-off, not prediction time, so only the league carries over.
  readonly matchesQuery = computed(() => ({ league: this.range()?.league }));
  /** Same scope as totals.overdueMatches: league and provider only. */
  readonly overdueQuery = computed(() => ({ overdue: true, league: this.range()?.league, providerId: this.range()?.providerId }));


  /** Every calendar day from the first to the last reported one: a category axis spaces dates evenly, so a gap of
   *  five days must show as five empty slots, not as the next point (F10). */
  readonly days = computed(() => {
    const rows = this.data()?.winRateOverTime ?? [];
    if (!rows.length) return [];
    const byDay = new Map(rows.map(r => [r.day, r]));
    const out: { day: string; row: (typeof rows)[number] | undefined }[] = [];
    for (let d = new Date(`${rows[0].day}T00:00:00Z`), end = new Date(`${rows[rows.length - 1].day}T00:00:00Z`); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const day = d.toISOString().slice(0, 10);
      out.push({ day, row: byDay.get(day) });
    }
    return out;
  });
  /** Straight segments between real days only: a curve or a bridged gap would draw win rates nobody recorded. */
  readonly winRateChart = computed(() => {
    const days = this.days();
    return {
      labels: days.map(d => d.day),
      datasets: [{ label: 'Win rate', data: days.map(d => d.row?.winRate == null ? null : d.row.winRate * 100), borderColor: () => SERIES[0],
        backgroundColor: () => SERIES[0] + FILL, fill: true, tension: 0, spanGaps: false, pointRadius: 3 }],
    };
  });
  /** Running total of the daily units as a step line; a day without staked picks keeps the total (UX-018). */
  readonly unitsChart = computed(() => {
    let total = 0;
    const days = this.days();
    return {
      labels: days.map(d => d.day),
      datasets: [{ label: 'Cumulative units', data: days.map(d => (total += Number(d.row?.units ?? 0))), borderColor: () => SERIES[1],
        backgroundColor: () => SERIES[1] + FILL, fill: 'origin', stepped: 'after' as const, pointRadius: 0 }],
    };
  });
  readonly unitsOptions: ChartOptions = {
    maintainAspectRatio: false,
    plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${units(ctx.parsed.y)} units` } } },
    scales: { x: { grid: { display: false } }, y: { grid: GRID, ticks: { callback: v => units(Number(v)) } } },
  };
  readonly resultChart = computed(() => {
    // Win/loss distribution of settled picks; pending ones would swamp it and are counted under the chart instead.
    const rows = (this.data()?.resultDistribution ?? []).filter(r => r.result !== 'PENDING' && r.picks > 0);
    return {
      labels: rows.map(r => humanize(r.result)),
      datasets: [{ data: rows.map(r => r.picks), backgroundColor: (ctx: { dataIndex: number }) => RESULT_COLORS[rows[ctx.dataIndex]?.result] ?? RESULT_COLORS['VOID'], borderWidth: 0, cutout: '68%' }],
    };
  });
  /** The busiest models, then every other one as a single "Others" bar. */
  readonly byModelRows = computed(() => {
    const rows = [...(this.data()?.predictionsByModel ?? [])].sort((x, y) => y.predictions - x.predictions);
    if (rows.length <= TOP_MODELS + 1) return rows;
    const rest = rows.slice(TOP_MODELS);
    return [...rows.slice(0, TOP_MODELS), { model: `Others (${rest.length})`, predictions: rest.reduce((n, r) => n + r.predictions, 0) }];
  });
  readonly byModelChart = computed(() => {
    const rows = this.byModelRows();
    return { labels: rows.map(r => r.model), datasets: [{ label: 'Predictions', data: rows.map(r => r.predictions), backgroundColor: () => SERIES[1], borderRadius: 4 }] };
  });
  readonly byMarketChart = computed(() => {
    const rows = this.data()?.predictionsByMarket ?? [];
    return { labels: rows.map(r => humanize(r.market)), datasets: [{ label: 'Picks', data: rows.map(r => r.picks), backgroundColor: (ctx: { dataIndex: number }) => SERIES[ctx.dataIndex % SERIES.length], borderRadius: 4 }] };
  });

  readonly byModelOptions: ChartOptions = {
    maintainAspectRatio: false, indexAxis: 'y', plugins: { legend: { display: false } },
    scales: { y: { grid: { display: false }, ticks: MODEL_TICKS }, x: { beginAtZero: true, grid: GRID, ticks: { precision: 0 } } },
  };
  /** Horizontal bars: market names are long, so they read better on the left axis. */
  readonly marketOptions: ChartOptions = { maintainAspectRatio: false, indexAxis: 'y', plugins: { legend: { display: false } }, scales: { y: { grid: { display: false } }, x: { beginAtZero: true, grid: GRID, ticks: { precision: 0 } } } };
  readonly pctOptions: ChartOptions = {
    maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: {
      label: ctx => `${Number(ctx.parsed.y).toFixed(1)}%`,
      afterLabel: ctx => { const r = this.days()[ctx.dataIndex]?.row; return r ? `${r.wins} won, ${r.losses} lost (n = ${r.wins + r.losses})` : ''; },
    } } },
    scales: { x: { grid: { display: false } }, y: { min: 0, max: 100, grid: GRID, ticks: { callback: v => `${v}%` } } },
  };
  readonly doughnutOptions: ChartOptions = { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, boxHeight: 12, padding: 14 } } } }; // cutout lives on the dataset

  /** "Nov 1 – Nov 19, 2026" for the period the API counted; `to` is an exclusive day end, so show the day before it. */
  readonly periodLabel = computed(() => {
    const { from, to } = this.data()?.period ?? {};
    if (!from && !to) return 'all time';
    const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const start = from ? day.format(new Date(from)) : 'start';
    const end = to ? day.format(new Date(new Date(to).getTime() - 1)) : 'today';
    return start === end ? start : `${start} – ${end}`;
  });

  load(f: Filters): void { this.range.set(f); }
}

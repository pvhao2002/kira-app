import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { apiError } from '../core/http';
import { AdminResultRequest, MATCH_STATUSES, MatchStatus, ResultHistory, ReviewItem, ScorePair } from '../core/models';
import { PageTitle } from '../core/page-title';
import { errorMessage, safeValue, viewState } from '../core/resource';
import { WIN_RATE_DEF, bidiSafe, fmtDateTime, humanize, lineSplit, num, pct, pickText, resultChanges, statRows } from '../shared/format';
import { ConfirmService, Dialog, ToastService } from '../shared/kit';
import { Select, SelectOption } from '../shared/select';
import { JsonView, ReasonAction, ReasonDialog, ResultTag, ScoreChip, StateView } from '../shared/ui';

interface ResultForm {
  status: MatchStatus; finalHome: number | null; finalAway: number | null; htHome: number | null; htAway: number | null;
  cornersHome: number | null; cornersAway: number | null; htCornersHome: number | null; htCornersAway: number | null; reason: string;
}
type PairKey = keyof Omit<ResultForm, 'status' | 'reason'>;
const PAIRS: { label: string; home: PairKey; away: PairKey; field: 'finalScore' | 'halfTimeScore' | 'finalCorners' | 'halfTimeCorners' }[] = [
  { label: 'Final score', home: 'finalHome', away: 'finalAway', field: 'finalScore' },
  { label: 'Half-time score', home: 'htHome', away: 'htAway', field: 'halfTimeScore' },
  { label: 'Corners', home: 'cornersHome', away: 'cornersAway', field: 'finalCorners' },
  { label: 'Half-time corners', home: 'htCornersHome', away: 'htCornersAway', field: 'halfTimeCorners' },
];
const MIN_REASON = 5;

@Component({
  selector: 'mm-match-detail',
  imports: [FormsModule, RouterLink, Dialog, ScoreChip, ResultTag, StateView, JsonView, ReasonDialog, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    h2, .sub, .hist-item { overflow-wrap: anywhere; min-width: 0; }
    .panel > header > div:first-child { min-width: 0; }
    .review-banner { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; }
    .pair { display: flex; align-items: center; gap: .4rem; }
    .pair .input { width: 5rem; }
    .head-actions { flex-wrap: wrap; justify-content: flex-end; }
    @media (max-width: 640px) { .head-actions { justify-content: flex-start; } }
    .outcome { margin-top: .75rem; }
    .pairs { display: grid; gap: .6rem; }
    .stat-team { max-width: 8rem; }
  `],
  template: `
    <div class="stack">
      <a routerLink="/matches" class="back-link"><i class="pi pi-arrow-left" aria-hidden="true"></i> Matches</a>
      <mm-state [state]="state()" [message]="error()" retryable (retry)="resource.reload()" />
      @if (detail(); as d) {
        <section class="panel">
          <header>
            <div>
              <h2>@if (d.match.homeLogo) { <img class="logo" [src]="d.match.homeLogo" alt="" /> }{{ bidi(d.match.homeTeam) }}
                <span class="muted-text">–</span>
                @if (d.match.awayLogo) { <img class="logo" [src]="d.match.awayLogo" alt="" /> }{{ bidi(d.match.awayTeam) }}</h2>
              <p class="muted-text sub">@if (d.match.leagueLogo) { <img class="logo" [src]="d.match.leagueLogo" alt="" /> }{{ bidi(d.match.league) }} · kick-off {{ fmt(d.match.startTime) }}@if (auth.isAdmin()) { · {{ bidi(d.match.providerName) }} · {{ bidi(d.match.externalMatchId) }} }</p>
            </div>
            <div class="row head-actions">
              <mm-result [value]="d.match.status" kind="status" />
              @if (auth.isAdmin()) {
                <button type="button" class="btn btn-outline btn-sm" data-testid="result-open" (click)="openResult()"><i class="pi pi-pencil" aria-hidden="true"></i>
                  {{ d.match.finalHomeScore === null ? 'Enter result' : 'Correct result' }}</button>
                @if (d.match.status === 'FINISHED' || d.match.status === 'CANCELLED') {
                  <button type="button" class="btn btn-outline btn-sm" data-testid="settle" [disabled]="settling()" (click)="settle()"><i class="pi" [class.pi-calculator]="!settling()" [class.pi-spinner]="settling()" [class.pi-spin]="settling()" aria-hidden="true"></i> Settle pending picks</button>
                }
              }
              @if (auth.isAdmin()) {
              <button type="button" class="btn btn-text btn-sm" data-testid="prompt-input-copy" [disabled]="copying()" (click)="copyPromptInput()"
                title="Copies the match result and every pick with its id, as JSON"><i class="pi" [class.pi-copy]="!copying()" [class.pi-spinner]="copying()" [class.pi-spin]="copying()" aria-hidden="true"></i> Copy settlement input</button>
              }
            </div>
          </header>
          <div class="facts">
            <div class="fact"><span class="fact-label">Full time</span><mm-score [home]="d.match.finalHomeScore" [away]="d.match.finalAwayScore" /></div>
            <div class="fact"><span class="fact-label">Half time</span><mm-score [home]="d.match.htHomeScore" [away]="d.match.htAwayScore" [muted]="true" /></div>
            <div class="fact"><span class="fact-label">Corners</span><mm-score [home]="d.match.finalHomeCorners" [away]="d.match.finalAwayCorners" [muted]="true" /></div>
            <div class="fact"><span class="fact-label">HT corners</span><mm-score [home]="d.match.htHomeCorners" [away]="d.match.htAwayCorners" [muted]="true" /></div>
            <div class="fact"><span class="fact-label">Result updated</span>{{ fmt(d.match.resultUpdatedAt) }}</div>
          </div>
          @if (outcome()) { <div class="alert alert-success outcome" role="status" data-testid="result-outcome">{{ outcome() }}</div> }
        </section>

        @if (review().length) {
          <section class="panel review-banner" role="status" data-testid="review-badge">
            <span class="tag tag-warn">{{ review().length }} {{ review().length === 1 ? 'pick needs' : 'picks need' }} review</span>
            <span class="muted-text">The result changed after these picks were settled; they would settle differently now. Win rates count the stored result until an admin recalculates.</span>
            @if (auth.isAdmin()) {
              <button type="button" class="btn btn-primary btn-sm" data-testid="review-recalc" (click)="openRecalc()">Recalculate all affected</button>
            }
          </section>
        }

        @if (d.fixture; as fx) { @if (fx.members.length > 1) {
          <section class="panel flush" data-testid="fixture-panel">
            <header><h2>Same game, {{ fx.members.length }} match rows</h2>
              <div class="row head-actions">
                @if (fx.resultMismatch) {
                  <span class="tag tag-warn" data-testid="result-mismatch" title="Finished rows of this game have different final scores">Result mismatch</span>
                }
                @if (auth.isAdmin()) {
                  <button type="button" class="btn btn-outline btn-sm" data-testid="fixture-unlink" (click)="unlink()"><i class="pi pi-link" aria-hidden="true"></i> Unlink this match</button>
                }
              </div></header>
            <div class="table-wrap"><table class="dt compact-sm" aria-label="Match rows of this game">
              <thead><tr><th>Provider</th><th>Match</th><th class="hide-sm">Kick-off</th><th>Status</th><th>Score</th></tr></thead>
              <tbody>
                @for (m of fx.members; track m.matchId) {
                <tr>
                  <td>{{ bidi(m.providerName) }}</td>
                  <td>@if (m.matchId === d.match.id) { {{ bidi(m.homeTeam) }} – {{ bidi(m.awayTeam) }} <span class="tag tag-info">This row</span> }
                    @else { <a [routerLink]="['/matches', m.matchId]">{{ bidi(m.homeTeam) }} – {{ bidi(m.awayTeam) }}</a> }
                    <span class="cell-sub">{{ bidi(m.externalMatchId) }}</span></td>
                  <td class="nowrap hide-sm">{{ fmt(m.startTime) }}</td>
                  <td class="nowrap"><mm-result [value]="m.status" kind="status" />@if (m.archivedAt) { <span class="tag tag-secondary">Archived</span> }</td>
                  <td><mm-score [home]="m.finalHomeScore" [away]="m.finalAwayScore" [muted]="m.status !== 'FINISHED'" /></td>
                </tr>
                }
              </tbody>
            </table></div>
          </section>
        } }

        @if (auth.isAdmin()) {
        <section class="panel flush">
          <header><div><h2>Models on this match</h2>
            <p class="muted-text sub">{{ winRateDef }}</p></div></header>
          <div class="table-wrap"><table class="dt compact-sm" aria-label="Models on this match">
            <thead><tr><th>Model</th><th class="num hide-sm">Predictions</th><th class="hide-sm">Latest</th><th class="hide-sm">Predicted score</th><th>Top pick</th><th class="num hide-sm">Prob.</th>
                <th class="num hide-sm">Price</th><th>Result</th><th class="num hide-sm">W / L</th><th class="num">Win rate</th><th class="num hide-sm">Pending</th></tr></thead>
            <tbody>
              @for (m of d.models; track m.modelId) {
              <tr>
                <td><a [routerLink]="['/models', m.modelId]">{{ m.modelName }}</a> <span class="cell-sub">{{ m.modelVersion }}</span>
                  @if (m.latest) { <a class="cell-sub show-sm" [routerLink]="['/predictions', m.latest.predictionId]">{{ fmt(m.latest.predictedAt) }}</a> }</td>
                <td class="num hide-sm">{{ m.predictions }}</td>
                <td class="nowrap hide-sm">
                  @if (m.latest) { <a [routerLink]="['/predictions', m.latest.predictionId]">{{ fmt(m.latest.predictedAt) }}</a>
                    <span class="cell-sub">{{ humanize(m.latest.predictionType) }}{{ m.latest.matchMinute !== null ? ' · ' + m.latest.matchMinute + "'" : '' }}</span> }
                </td>
                <td class="hide-sm"><mm-score [home]="m.latest?.predictedHomeScore" [away]="m.latest?.predictedAwayScore" [muted]="true" /></td>
                <td class="nowrap" [title]="lineSplit(m.latest?.topPickMarket, m.latest?.topPickLine)">{{ pickText(m.latest?.topPickMarket, m.latest?.topPick, m.latest?.topPickLine) }}</td>
                <td class="num hide-sm">{{ pct(m.latest?.topPickProbability) }}</td>
                <td class="num hide-sm">{{ num(m.latest?.topPickPrice) }}</td>
                <td data-testid="model-result">
                  @if (reviewOf(m.latest?.predictionId, m.latest?.topPickMarket, m.latest?.topPick); as r) {
                    <span class="tag tag-warn" [title]="'Stored ' + humanize(r.currentResult) + ', the corrected result gives ' + humanize(r.newResult)">Needs review</span>
                    <span class="cell-sub">{{ humanize(r.currentResult) }} → {{ humanize(r.newResult) }}</span>
                  } @else { <mm-result [value]="m.latest?.topPickResult" /> }
                </td>
                <td class="num hide-sm"><span [class.win]="m.wins > 0">{{ m.wins }}</span> / <span [class.loss]="m.losses > 0">{{ m.losses }}</span></td>
                <td class="num">{{ pct(m.winRate) }}</td>
                <td class="num hide-sm">{{ m.pending }}</td>
              </tr>
              } @empty { <tr><td colspan="11" class="empty">No model has predicted this match yet.</td></tr> }
            </tbody>
          </table></div>
        </section>
        }

        <section class="panel flush" id="prediction-history" data-testid="prediction-history">
          <header><h2>Prediction history ({{ predPage() ? predTotal() : '—' }})</h2>
            @if (predTotal() > predictions().length) {
              <span class="muted-text">Showing the latest {{ predictions().length }}
                · <a [routerLink]="['/predictions']" [queryParams]="{ matchId: id(), from: '', to: '' }">See all in Predictions</a></span>
            }</header>
          <div class="table-wrap"><table class="dt compact-sm" aria-label="Prediction history" [attr.aria-busy]="predResource.isLoading()">
            <thead><tr><th>Predicted</th>@if (auth.isAdmin()) { <th>Model</th> }<th class="hide-sm">Type</th><th class="hide-sm">Score then</th><th>Top pick</th><th class="num hide-sm">Prob.</th><th>Result</th></tr></thead>
            <tbody>
              @for (p of predictions(); track p.id) {
              <tr>
                <td class="nowrap"><a [routerLink]="['/predictions', p.id]">{{ fmt(p.predictedAt) }}</a></td>
                @if (auth.isAdmin()) { <td>{{ p.modelName }} <span class="cell-sub">{{ p.modelVersion }}</span></td> }
                <td class="hide-sm">{{ humanize(p.predictionType) }}{{ p.matchMinute !== null ? ' · ' + p.matchMinute + "'" : '' }}</td>
                <td class="hide-sm">@if (p.predictionType === 'LIVE') { <mm-score [home]="p.currentHomeScore" [away]="p.currentAwayScore" [muted]="true" /> } @else { — }</td>
                <td class="nowrap" [title]="lineSplit(p.topPickMarket, p.topPickLine)">{{ pickText(p.topPickMarket, p.topPick, p.topPickLine, p.topPickLineDisplay) }}</td>
                <td class="num hide-sm">{{ pct(p.topPickProbability) }}</td>
                <td><mm-result [value]="p.settlementStatus" /></td>
              </tr>
              } @empty {
                <tr><td [attr.colspan]="auth.isAdmin() ? 7 : 6" class="empty">
                  @if (predResource.error()) { <mm-state state="error" [message]="predError()" retryable (retry)="predResource.reload()" /> }
                  @else if (predResource.isLoading()) { <mm-state state="loading" [rows]="3" /> }
                  @else { No predictions yet. }
                </td></tr>
              }
            </tbody>
          </table></div>
        </section>

        <div class="grid-2 align-start">
          <section class="panel">
            <header><h2>Latest live stats</h2>@if (d.latestStats) { <span class="muted-text">{{ d.latestStats.matchMinute ?? '—' }}' · {{ fmt(d.latestStats.predictedAt) }}</span> }</header>
            @if (d.latestStats; as s) {
              <div class="table-wrap"><table class="dt" aria-label="Latest live stats"><thead><tr><th>Stat</th>
                <th class="num"><span class="truncate stat-team" [title]="bidi(d.match.homeTeam)">{{ bidi(d.match.homeTeam) }}</span></th>
                <th class="num"><span class="truncate stat-team" [title]="bidi(d.match.awayTeam)">{{ bidi(d.match.awayTeam) }}</span></th></tr></thead>
                <tbody>@for (r of statRows(s); track r[0]) { <tr><td>{{ r[0] }}</td><td class="num">{{ r[1] ?? '—' }}</td><td class="num">{{ r[2] ?? '—' }}</td></tr> }</tbody></table></div>
            } @else { <p class="muted-text">No stats were sent with predictions for this match.</p> }
          </section>
          <section class="panel" data-testid="result-history">
            <header><h2>Result history</h2></header>
            @for (h of d.resultHistory; track h.id) {
              <div class="hist-item">
                <strong>{{ fmt(h.changedAt) }}</strong> <span class="muted-text">· {{ humanize(h.changeSource) }}@if (who(h)) { · by {{ who(h) }} }</span>
                @if (h.newResult['startTime']) { <span class="tag tag-info">Kick-off moved</span> }
                @if (why(h)) { <div class="muted-text">Reason: {{ why(h) }}</div> }
                @if (changes(h.previousResult, h.newResult); as rows) {
                  @if (rows.length) {
                    <div class="table-wrap"><table class="dt" [attr.aria-label]="'Changes on ' + fmt(h.changedAt)">
                      <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
                      <tbody>@for (c of rows; track c.field) { <tr><td>{{ c.field }}</td><td class="muted-text">{{ c.before }}</td><td><strong>{{ c.after }}</strong></td></tr> }</tbody>
                    </table></div>
                  } @else { <p class="muted-text">No field changed.</p> }
                }
                <details class="raw"><summary>View JSON</summary><mm-json [value]="{ previous: h.previousResult, new: h.newResult }" /></details>
              </div>
            } @empty { <p class="muted-text">No result has been reported yet.</p> }
          </section>
        </div>
      }
    </div>

    <mm-dialog [open]="resultOpen()" [busy]="savingResult()" (closed)="resultOpen.set(false)" header="Match result">
      @if (resultOpen()) {
        <form class="stack" (ngSubmit)="submitResult()">
          <p class="muted-text">Saved as an admin result in the result history. FINISHED or CANCELLED settles the pending picks;
            already-settled picks that now differ are flagged for review, never changed silently.</p>
          <div class="field"><label for="res-status">Status</label>
            <mm-select id="res-status" class="w-full" style="width: 100%" name="status" [(ngModel)]="resultForm.status" [options]="statusOptions" autofocus />
          </div>
          <div class="pairs">
            @for (p of pairs; track p.field) {
              <fieldset class="field"><legend>{{ p.label }} (home : away)</legend>
                <span class="pair">
                  <input class="input" type="number" min="0" max="99" step="1" [name]="p.home" [(ngModel)]="resultForm[p.home]" [attr.aria-label]="p.label + ' home'"
                    [attr.aria-invalid]="resultErrorField() === p.field || null" [attr.aria-describedby]="resultErrorField() === p.field ? 'res-error' : null">
                  <span aria-hidden="true">:</span>
                  <input class="input" type="number" min="0" max="99" step="1" [name]="p.away" [(ngModel)]="resultForm[p.away]" [attr.aria-label]="p.label + ' away'"
                    [attr.aria-invalid]="resultErrorField() === p.field || null" [attr.aria-describedby]="resultErrorField() === p.field ? 'res-error' : null">
                </span></fieldset>
            }
          </div>
          <div class="field"><label for="res-reason">Reason (optional)</label>
            <textarea class="input" id="res-reason" name="reason" [(ngModel)]="resultForm.reason" rows="2" maxlength="2000"></textarea></div>
          @if (resultError()) { <div class="field-error" id="res-error" role="alert">{{ resultError() }}</div> }
          <div class="dialog-actions">
            <button type="button" class="btn btn-text" (click)="resultOpen.set(false)">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="savingResult()">
              @if (savingResult()) { <i class="pi pi-spinner pi-spin" aria-hidden="true"></i> } Save result</button>
          </div>
        </form>
      }
    </mm-dialog>

    <mm-dialog [open]="recalcOpen()" [busy]="recalcPending()" (closed)="recalcOpen.set(false)" header="Recalculate affected picks">
      @if (recalcOpen()) {
        <form class="stack" (ngSubmit)="recalculateAll()">
          <p class="muted-text">These picks get a new result from the current match result. The old results stay in history, marked superseded:</p>
          <ul class="muted-text">@for (r of review(); track r.pickId) { <li>{{ r.market }} {{ r.pick }}: {{ humanize(r.currentResult) }} → <strong>{{ humanize(r.newResult) }}</strong></li> }</ul>
          <div class="field"><label for="rc-reason">Reason</label>
            <textarea class="input" id="rc-reason" name="reason" [(ngModel)]="recalcReason" rows="3" maxlength="2000" required [attr.minlength]="minReason" autofocus aria-describedby="rc-hint"></textarea>
            <small id="rc-hint" class="muted-text">At least {{ minReason }} characters; it is stored with every new result.</small></div>
          @if (recalcError()) { <div class="field-error" role="alert">{{ recalcError() }}</div> }
          <div class="dialog-actions">
            <button type="button" class="btn btn-text" (click)="recalcOpen.set(false)">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="recalcPending() || recalcReason.trim().length < minReason">
              @if (recalcPending()) { <i class="pi pi-spinner pi-spin" aria-hidden="true"></i> } Recalculate {{ review().length }}</button>
          </div>
        </form>
      }
    </mm-dialog>
    <mm-reason-dialog [action]="action()" (closed)="action.set(null)" />`,
})
export class MatchDetailPage {
  readonly id = input.required<string>();
  private readonly api = inject(ApiService);
  private readonly messages = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthService);
  readonly resource = this.api.matchResource(() => this.id());
  private readonly reviewResource = rxResource({ params: () => this.id(), stream: ({ params }) => this.api.needsReview({ matchId: params }) });
  readonly predResource = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.predictions({ matchId: params }, { page: 0, size: 100, sort: 'predictedAt,desc' }),
  });
  readonly state = viewState(this.resource);
  readonly error = errorMessage(this.resource);
  readonly detail = safeValue(this.resource);
  readonly review = safeValue(this.reviewResource, []);
  readonly predPage = safeValue(this.predResource);
  readonly predError = errorMessage(this.predResource);
  readonly predictions = computed(() => this.predPage()?.data ?? []);
  readonly predTotal = computed(() => this.predPage()?.meta.totalElements ?? 0);
  readonly settling = signal(false);
  readonly resultOpen = signal(false);
  readonly savingResult = signal(false);
  readonly resultError = signal('');
  /** The score pair a validation error is about, so its inputs get aria-invalid. */
  readonly resultErrorField = signal<string | null>(null);
  readonly copying = signal(false);
  readonly outcome = signal('');
  readonly recalcOpen = signal(false);
  readonly recalcPending = signal(false);
  readonly recalcError = signal('');
  readonly action = signal<ReasonAction | null>(null);
  resultForm: ResultForm = MatchDetailPage.emptyForm();
  recalcReason = '';
  readonly statusOptions: SelectOption[] = MATCH_STATUSES.map(s => ({ value: s, label: humanize(s) }));
  readonly pairs = PAIRS;
  readonly minReason = MIN_REASON;
  readonly fmt = fmtDateTime;
  readonly pct = pct;
  readonly num = num;
  readonly winRateDef = WIN_RATE_DEF;
  readonly humanize = humanize;
  readonly statRows = statRows;
  readonly changes = resultChanges;
  readonly pickText = pickText;
  readonly lineSplit = lineSplit;
  readonly bidi = bidiSafe;

  constructor() {
    const title = inject(PageTitle);
    effect(() => { const m = this.detail()?.match; if (m) title.set(`${bidiSafe(m.homeTeam)} – ${bidiSafe(m.awayTeam)}`); });
    effect(() => { this.id(); this.outcome.set(''); });
  }

  private static emptyForm(): ResultForm {
    return { status: 'FINISHED', finalHome: null, finalAway: null, htHome: null, htAway: null, cornersHome: null,
      cornersAway: null, htCornersHome: null, htCornersAway: null, reason: '' };
  }

  reviewOf(predictionId: string | undefined, market: string | null | undefined, pick: string | null | undefined): ReviewItem | undefined {
    return this.review().find(r => r.predictionId === predictionId && r.market === market && r.pick === pick);
  }

  who(h: ResultHistory): string { return typeof h.newResult['changedBy'] === 'string' ? h.newResult['changedBy'] : ''; }
  why(h: ResultHistory): string { return typeof h.newResult['reason'] === 'string' ? h.newResult['reason'] : ''; }

  private reload(): void {
    this.resource.reload();
    this.reviewResource.reload();
    this.predResource.reload();
  }

  async settle(): Promise<void> {
    if (this.settling()) return;
    const ok = await this.confirm.ask({
      header: 'Settle pending picks', acceptLabel: 'Settle',
      message: 'Pending picks of this match get a result from the stored match result now. Picks that are already settled are not changed.',
    });
    if (!ok) return;
    this.settling.set(true);
    this.api.settleMatch(this.id()).subscribe({
      next: r => {
        this.settling.set(false);
        this.messages.add({ severity: 'success', summary: 'Settled', detail: `${r.settled} settled, ${r.alreadySettled} already settled, ${r.pending} pending.` });
        this.reload();
      },
      error: e => { this.settling.set(false); this.messages.add({ severity: 'error', summary: 'Settlement failed', detail: apiError(e).message }); },
    });
  }

  openResult(): void {
    const m = this.detail()?.match;
    if (!m) return;
    this.resultForm = {
      status: m.status === 'SCHEDULED' || m.status === 'LIVE' ? 'FINISHED' : m.status,
      finalHome: m.finalHomeScore, finalAway: m.finalAwayScore, htHome: m.htHomeScore, htAway: m.htAwayScore,
      cornersHome: m.finalHomeCorners, cornersAway: m.finalAwayCorners, htCornersHome: m.htHomeCorners, htCornersAway: m.htAwayCorners,
      reason: '',
    };
    this.resultError.set('');
    this.resultErrorField.set(null);
    this.resultOpen.set(true);
  }

  submitResult(): void {
    if (this.savingResult()) return;   // a double click sends once
    const f = this.resultForm;
    const body: AdminResultRequest = { status: f.status };
    for (const p of PAIRS) {
      const home = f[p.home], away = f[p.away];
      if (home === null && away === null) continue;
      if (home === null || away === null || !Number.isInteger(home) || !Number.isInteger(away) || home < 0 || home > 99 || away < 0 || away > 99) {
        this.resultError.set(`${p.label}: enter whole numbers from 0 to 99 for both sides, or leave both empty.`);
        this.resultErrorField.set(p.field);
        return;
      }
      body[p.field] = { home, away } satisfies ScorePair;
    }
    if (f.status === 'FINISHED' && !body.finalScore) { this.resultError.set('A FINISHED match needs the final score.'); this.resultErrorField.set('finalScore'); return; }
    if (f.reason.trim()) body.reason = f.reason.trim();
    this.resultError.set('');
    this.resultErrorField.set(null);
    this.savingResult.set(true);
    this.api.enterMatchResult(this.id(), body).subscribe({
      next: r => {
        this.savingResult.set(false);
        this.resultOpen.set(false);
        const s = r.settlement;
        const shared = r.propagatedTo?.length ? ` Also applied to ${r.propagatedTo.length} linked match ${r.propagatedTo.length === 1 ? 'row' : 'rows'} of this game.` : '';
        this.outcome.set((!r.changed ? 'Nothing changed: this result was already stored.'
          : s ? `Result saved. Settlement: ${s.settled} settled, ${s.alreadySettled} already settled, ${s.pending} pending, ${s.needsReview} need review.`
          : 'Result saved. Picks settle when the match is Finished or Cancelled.') + shared);
        this.reload();
      },
      error: e => {
        this.savingResult.set(false);
        const err = apiError(e);
        this.resultError.set([err.message, ...Object.entries(err.fieldErrors ?? {}).map(([k, v]) => `${k}: ${v}`)].join(' '));
      },
    });
  }

  /** Admin: takes this row out of its fixture; predictions, results and settlement stay as they are. */
  unlink(): void {
    this.action.set({
      header: 'Unlink this match from the game', label: 'Unlink',
      message: 'This row gets a fixture of its own, so model comparison shows it alone again. Predictions, results and settlement do not change.',
      run: reason => this.api.unlinkMatch(this.id(), reason),
      done: () => this.reload(),
    });
  }

  openRecalc(): void {
    this.recalcReason = '';
    this.recalcError.set('');
    this.recalcOpen.set(true);
  }

  recalculateAll(): void {
    if (this.recalcPending() || this.recalcReason.trim().length < MIN_REASON) return;
    this.recalcPending.set(true);
    this.api.recalculateMatch(this.id(), this.recalcReason.trim()).subscribe({
      next: rows => {
        this.recalcPending.set(false);
        this.recalcOpen.set(false);
        this.messages.add({ severity: 'success', summary: 'Recalculated', detail: `${rows.length} ${rows.length === 1 ? 'pick' : 'picks'} recalculated.` });
        this.reload();
      },
      error: e => { this.recalcPending.set(false); this.recalcError.set(apiError(e).message); },
    });
  }

  copyPromptInput(): void {
    if (this.copying()) return;
    this.copying.set(true);
    this.api.settlementPromptInput(this.id()).subscribe({
      next: x => { this.copying.set(false); this.messages.copy(JSON.stringify(x, null, 2), 'settlement input'); },
      error: e => { this.copying.set(false); this.messages.add({ severity: 'error', summary: 'Copy failed', detail: apiError(e).message }); },
    });
  }
}

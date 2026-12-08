import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../core/api.service';
import { apiErrorText } from '../core/http';
import { errorMessage, keepPrevious, viewState } from '../core/resource';
import { CopyService } from '../shared/copy';
import { fmtDateTime, num, pct, pickText } from '../shared/format';
import { Paginator, ToastService } from '../shared/kit';
import { ResultTag, StateView } from '../shared/ui';

/**
 * The signed-in user's saved parlays, newest first, each settled from its legs' current results. "Get prompt parlay"
 * opens an AI parlay: for 3 hours an agent working from the copied prompt adds legs to it.
 */
@Component({
  selector: 'mm-parlays',
  imports: [Paginator, ResultTag, RouterLink, StateView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack">
      <p class="page-note">Build a parlay from a prediction's Picks tab with <strong>Add to parlay</strong>, one pick per match.
        A parlay loses on any losing pick; a half win pays (1 + price) / 2, a push or void pays 1, a half loss 0.5.
        <strong>Get prompt parlay</strong> opens an AI parlay and copies its prompt: legs the agent sends in the next
        3 hours join it (prices 1.30 or more, one goal and one corner leg per match). With one leg or none at close it is void.</p>
      <section class="panel ai-bar">
        <label class="field">Stake (optional)
          <input type="number" min="0" step="any" inputmode="decimal" data-testid="ai-stake" [value]="stake()"
            (input)="stake.set($any($event.target).value)" />
        </label>
        <button type="button" class="btn" data-testid="get-parlay-prompt" [disabled]="creating()" (click)="getPrompt()">
          <i class="pi pi-copy" aria-hidden="true"></i> Get prompt parlay</button>
      </section>
      @if (data(); as page) {
        @for (x of page.data; track x.id) {
          <section class="panel stack parlay" data-testid="parlay">
            <div class="parlay-head">
              <div><strong>{{ x.closesAt ? 'AI parlay' : x.legs.length + '-pick parlay' }}</strong>
                <span class="cell-sub">{{ fmt(x.createdAt) }}@if (x.open) { · Open until {{ fmt(x.closesAt) }} }</span></div>
              <div class="figures">
                <span>Odds <strong>{{ num(x.totalOdds) }}</strong></span>
                @if (x.stake !== null) { <span>Stake <strong>{{ num(x.stake) }}</strong></span> }
                @if (x.payout !== null) { <span>Payout <strong>{{ num(x.payout) }}</strong></span>
                  <span>Profit <strong [class.win]="x.profit! > 0" [class.loss]="x.profit! < 0">{{ num(x.profit) }}</strong></span> }
                <mm-result [value]="x.result" />
                <button type="button" class="btn btn-text btn-icon" [disabled]="deleting() === x.id" [attr.aria-label]="'Delete parlay of ' + fmt(x.createdAt)"
                  (click)="remove(x.id)"><i class="pi pi-trash" aria-hidden="true"></i></button>
              </div>
            </div>
            @if (x.legs.length) {
              <div class="table-wrap"><table class="dt compact-sm" aria-label="Parlay picks">
                <thead><tr><th>Match</th><th class="hide-sm">Kick-off</th><th>Pick</th><th class="num">Price</th>
                  @if (x.closesAt) { <th class="num hide-sm">Prob.</th> }<th>Result</th></tr></thead>
                <tbody>@for (l of x.legs; track l.legId ?? l.pickId) {
                  <tr><td>@if (l.predictionId) { <a [routerLink]="['/predictions', l.predictionId]">{{ l.homeTeam }} – {{ l.awayTeam }}</a> }
                      @else { {{ l.homeTeam }} – {{ l.awayTeam }} }<span class="cell-sub">{{ l.league }}@if (l.stage === 'LIVE') { · Live }</span></td>
                    <td class="hide-sm nowrap">{{ fmt(l.startTime) }}</td><td class="nowrap">{{ pickText(l.market, l.pick, l.line, l.lineDisplay) }}</td>
                    <td class="num">{{ num(l.price) }}</td>
                    @if (x.closesAt) { <td class="num hide-sm">{{ pct(l.probability, 0) }}</td> }
                    <td><mm-result [value]="l.result" /></td></tr>
                }</tbody>
              </table></div>
            } @else {
              <span class="cell-sub">No legs yet.</span>
            }
          </section>
        } @empty {
          <div class="panel empty-state"><i class="pi pi-ticket" aria-hidden="true"></i><strong>No parlays yet</strong>
            <span>Open a prediction and use Add to parlay on its picks, or use Get prompt parlay.</span></div>
        }
        @if (page.meta.totalElements > page.meta.size) {
          <mm-paginator [page]="page.meta.page" [size]="page.meta.size" [total]="page.meta.totalElements"
            [sizes]="[]" unit="parlays" (pageChange)="pageNo.set($event.page)" />
        }
      } @else {
        <mm-state [state]="state()" [message]="error()" retryable (retry)="resource.reload()" />
      }
    </div>`,
  styles: `
    .ai-bar { display: flex; gap: .75rem; align-items: end; flex-wrap: wrap; }
    .ai-bar input { width: 9rem; }
    .parlay-head { display: flex; justify-content: space-between; gap: .75rem; flex-wrap: wrap; align-items: center; }
    .parlay-head > div:first-child { display: grid; }
    .figures { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; font-size: var(--fs-sm); color: var(--mm-ink-2); }
    .figures strong { color: var(--mm-ink); font-variant-numeric: tabular-nums; }`,
})
export class ParlaysPage {
  private readonly api = inject(ApiService);
  private readonly toasts = inject(ToastService);
  private readonly clipboard = inject(CopyService);
  private readonly destroy = inject(DestroyRef);
  readonly pageNo = signal(0);
  readonly resource = this.api.parlaysResource(this.pageNo);
  readonly data = keepPrevious(this.resource);
  readonly state = viewState(this.resource);
  readonly error = errorMessage(this.resource);
  readonly deleting = signal<string | null>(null);
  readonly stake = signal('');
  readonly creating = signal(false);
  readonly fmt = fmtDateTime;
  readonly num = num;
  readonly pct = pct;
  readonly pickText = pickText;

  getPrompt(): void {
    const raw = this.stake().trim();
    const stake = raw === '' ? null : Number(raw);
    if (stake !== null && !(stake > 0)) {
      this.toasts.add({ severity: 'error', summary: 'Invalid stake', detail: 'Enter a stake above 0, or leave it empty.' });
      return;
    }
    this.creating.set(true);
    this.api.createAiParlay(stake).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: r => {
        this.creating.set(false);
        void this.clipboard.copy(r.prompt, 'Parlay prompt', { severity: 'success', summary: 'Parlay opened',
          detail: `Prompt copied. Legs sent until ${fmtDateTime(r.closesAt)} join this parlay.` });
        this.resource.reload();
      },
      error: e => { this.creating.set(false); this.toasts.add({ severity: 'error', summary: 'Could not open a parlay', detail: apiErrorText(e) }); },
    });
  }

  remove(id: string): void {
    if (!confirm('Delete this parlay?')) return;
    this.deleting.set(id);
    this.api.deleteParlay(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => { this.deleting.set(null); this.resource.reload(); },
      error: e => { this.deleting.set(null); this.toasts.add({ severity: 'error', summary: 'Delete failed', detail: apiErrorText(e) }); },
    });
  }
}

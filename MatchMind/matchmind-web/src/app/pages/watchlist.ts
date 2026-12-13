import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { apiErrorText } from '../core/http';
import { Watchlist, WatchMatch } from '../core/models';
import { fmtShort } from '../shared/format';
import { ToastService } from '../shared/kit';

export interface LeagueGroup { league: string; watched: boolean; matches: WatchMatch[]; }

/** The browser's local day {@code offset} days from today, as the API's [from, to) instants. */
export function localDay(offset: number, now = new Date()): { from: string; to: string } {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

/** Matches grouped by league in the API's order (league, then kick-off). */
export function groupByLeague(w: Watchlist): LeagueGroup[] {
  const watched = new Set(w.leagues);
  const groups = new Map<string, LeagueGroup>();
  for (const m of w.matches) {
    const g = groups.get(m.league) ?? { league: m.league, watched: watched.has(m.league), matches: [] };
    g.matches.push(m);
    groups.set(m.league, g);
  }
  return [...groups.values()];
}

const DAYS = [{ offset: 0, label: 'Today' }, { offset: 1, label: 'Tomorrow' }, { offset: 2, label: 'In 2 days' }];

/**
 * Pick what the prediction job predicts (docs/agents/aiscore-predict.md): watch a whole league (its matches today and
 * later) and/or tick single matches. A ticked or unticked match overrides its league until "Follow league".
 */
@Component({
  selector: 'mm-watchlist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel stack">
      <p class="page-note">The prediction job predicts the ticked matches once about 10 minutes before kick-off and once
        live after minute 20. Watching a league also picks its future matches. Matches come from the daily AiScore fetch.</p>
      <div class="row" role="group" aria-label="Day">
        @for (d of days; track d.offset) {
          <button type="button" class="btn btn-sm" [class.btn-primary]="day() === d.offset" [class.btn-outline]="day() !== d.offset"
                  [attr.aria-pressed]="day() === d.offset" (click)="load(d.offset)">{{ d.label }}</button>
        }
        <span class="muted-text">{{ summary() }}</span>
      </div>
      @if (error()) { <div class="alert alert-error" role="alert">{{ error() }}</div> }
      @if (loading() && !groups().length) { <p class="muted-text">Loading…</p> }
      @else if (!groups().length && !error()) { <p class="muted-text">No AiScore matches for this day yet.</p> }
      @for (g of groups(); track g.league) {
        <div class="league" [attr.data-league]="g.league">
          <label class="league-head">
            <input type="checkbox" [checked]="g.watched" [disabled]="busy()" (change)="toggleLeague(g)" />
            @if (g.matches[0].leagueLogo) { <img class="logo" [src]="g.matches[0].leagueLogo" alt="" loading="lazy" /> }
            <strong>{{ g.league }}</strong> <span class="muted-text">{{ g.matches.length }} matches · watch whole league</span>
          </label>
          <div class="table-wrap"><table class="dt compact-sm">
            <caption class="sr-only">{{ g.league }}</caption>
            <thead><tr><th>Predict</th><th>Kick-off</th><th>Match</th><th class="hide-sm">Status</th><th></th></tr></thead>
            <tbody>@for (m of g.matches; track m.id) {
              <tr [attr.data-match]="m.externalMatchId">
                <td><input type="checkbox" [checked]="m.watched" [disabled]="busy()" (change)="toggleMatch(m)"
                           [attr.aria-label]="'Predict ' + m.homeTeam + ' v ' + m.awayTeam" /></td>
                <td>{{ fmt(m.startTime) }}</td>
                <td>@if (m.homeLogo) { <img class="logo" [src]="m.homeLogo" alt="" loading="lazy" /> }{{ m.homeTeam }} v
                  @if (m.awayLogo) { <img class="logo" [src]="m.awayLogo" alt="" loading="lazy" /> }{{ m.awayTeam }}</td>
                <td class="hide-sm">{{ m.status }}</td>
                <td>@if (m.override !== null) {
                  <button type="button" class="btn btn-text btn-sm" [disabled]="busy()" (click)="follow(m)">Follow league</button>
                }</td>
              </tr>
            }</tbody>
          </table></div>
        </div>
      }
    </section>`,
  styles: `
    .league { display: grid; gap: .35rem; }
    .league-head { display: flex; gap: .5rem; align-items: center; }`,
})
export class WatchlistPage {
  private readonly api = inject(ApiService);
  private readonly toasts = inject(ToastService);
  readonly days = DAYS;
  readonly day = signal(1);
  readonly data = signal<Watchlist | null>(null);
  readonly groups = computed(() => { const d = this.data(); return d ? groupByLeague(d) : []; });
  readonly summary = computed(() => {
    const m = this.data()?.matches ?? [];
    return m.length ? `${m.filter(x => x.watched).length} of ${m.length} matches picked` : '';
  });
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly fmt = fmtShort;

  constructor() { void this.load(1); }

  async load(offset: number): Promise<void> {
    this.day.set(offset);
    this.loading.set(true);
    this.error.set('');
    const { from, to } = localDay(offset);
    try {
      const d = await firstValueFrom(this.api.watchlist(from, to));
      if (this.day() === offset) this.data.set(d);
    } catch (e) {
      this.error.set(apiErrorText(e));
    } finally {
      this.loading.set(false);
    }
  }

  toggleLeague(g: LeagueGroup): Promise<void> { return this.change(this.api.watchLeague(g.league, !g.watched)); }
  toggleMatch(m: WatchMatch): Promise<void> { return this.change(this.api.watchMatch(m.id, !m.watched)); }
  follow(m: WatchMatch): Promise<void> { return this.change(this.api.watchMatch(m.id, null)); }

  /** Each change is saved at once, then the day reloads so every effective tick comes from the server. */
  private async change(call: ReturnType<ApiService['watchMatch']>): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(call);
      await this.load(this.day());
    } catch (e) {
      this.toasts.add({ severity: 'error', summary: 'Could not save', detail: apiErrorText(e) });
      await this.load(this.day());
    } finally {
      this.busy.set(false);
    }
  }
}

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { WatchMatch } from '../core/models';
import { WatchlistPage, groupByLeague, localDay } from './watchlist';

const m = (id: string, league: string, watched: boolean, override: boolean | null = null): WatchMatch => ({
  id, externalMatchId: 'aiscore:' + id, league, homeTeam: 'H' + id, awayTeam: 'A' + id, startTime: '2026-12-14T14:00:00Z',
  status: 'SCHEDULED', leagueWatched: false, override, watched,
});

describe('watchlist helpers', () => {
  it('groups by league and marks the watched ones', () => {
    const g = groupByLeague({ leagues: ['EPL'], matches: [m('1', 'EPL', true), m('2', 'EPL', false, false), m('3', 'Liga', true, true)] });
    expect(g.map(x => [x.league, x.watched, x.matches.length])).toEqual([['EPL', true, 2], ['Liga', false, 1]]);
  });

  it('gives a whole local day', () => {
    const d = localDay(1, new Date(2026, 11, 13, 22, 30));
    expect(new Date(d.to).getTime() - new Date(d.from).getTime()).toBe(24 * 3600 * 1000);
    expect(new Date(d.from).getDate()).toBe(14);
  });
});

describe('WatchlistPage', () => {
  it('loads tomorrow, saves a tick and reloads', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(WatchlistPage);
    const http = TestBed.inject(HttpTestingController);
    const tomorrow = localDay(1);
    const list = { leagues: [], matches: [m('1', 'EPL', false)] };
    http.expectOne(r => r.url === '/api/v1/watchlist' && r.params.get('from') === tomorrow.from).flush(list);
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('H1 v A1');
    expect(el.textContent).toContain('0 of 1 matches picked');

    const saving = fixture.componentInstance.toggleMatch(list.matches[0]);
    const put = http.expectOne('/api/v1/watchlist/matches/1');
    expect(put.request.body).toEqual({ watched: true });
    put.flush(null);
    await Promise.resolve();
    http.expectOne(r => r.url === '/api/v1/watchlist').flush({ leagues: [], matches: [m('1', 'EPL', true, true)] });
    await saving;
    fixture.detectChanges();
    expect(el.textContent).toContain('1 of 1 matches picked');
    expect(el.textContent).toContain('Follow league');
    http.verify();
  });
});

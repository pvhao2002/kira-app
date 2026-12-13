import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { FeedPage, readFeed } from './feed';

describe('readFeed', () => {
  it('tells a matches body from results and rejects anything else', () => {
    expect(readFeed('{"matches": []}')).toMatchObject({ kind: 'matches', bodies: ['{"matches":[]}'] });
    const results = readFeed('[{"externalMatchId": "aiscore:a", "status": "FINISHED"}, {"externalMatchId": "aiscore:b", "status": "POSTPONED"}]');
    expect(results.kind).toBe('results');
    expect(results.bodies).toHaveLength(2);
    expect(readFeed('{"externalMatchId": "aiscore:a", "status": "FINISHED"}').bodies).toHaveLength(1);
    expect(readFeed('{"foo": 1}').kind).toBeNull();
    expect(readFeed('{not json').error).toContain('not valid JSON');
  });
});

describe('FeedPage', () => {
  it('sends the pasted body and writes the outcome as plain text', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(FeedPage);
    const http = TestBed.inject(HttpTestingController);
    const page = fixture.componentInstance;
    page.onText('{"matches": [{"externalMatchId": "aiscore:a"}]}');
    const sent = page.send();
    const req = http.expectOne('/api/v1/matches/feed');
    expect(req.request.body).toBe('{"matches":[{"externalMatchId":"aiscore:a"}]}');
    req.flush({ received: 1, created: 0, updated: 0, oddsAdded: 0, liveUpdated: 0,
      rejected: [{ index: 0, externalMatchId: 'aiscore:a', code: 'ODDS_REQUIRED', message: 'A new match must be sent with its odds', fieldErrors: {} }] });
    await sent;
    fixture.detectChanges();
    const out = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="feed-result"]')!.textContent!;
    expect(out).toContain('OK received=1 created=0');
    expect(out).toContain('REJECTED #0 aiscore:a ODDS_REQUIRED');

    page.onText('{"externalMatchId": "aiscore:a", "status": "FINISHED"}');
    const result = page.send();
    http.expectOne('/api/v1/matches/feed/results').flush({ status: 404, code: 'MATCH_NOT_FOUND', message: 'No such match' }, { status: 404, statusText: 'Not Found' });
    await result;
    expect(page.lines()[0]).toBe('ERROR aiscore:a: 404 MATCH_NOT_FOUND No such match');
    http.verify();
  });

  it('lists what is due for an agent as plain lines', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const page = TestBed.createComponent(FeedPage).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    page.agent.set('gemini');
    let done = page.loadDue();
    http.expectOne('/api/v1/watchlist/due?provider=gemini').flush([{ matchId: 'm', externalMatchId: 'aiscore:a', league: 'EPL',
      homeTeam: 'Arsenal', awayTeam: 'Chelsea', startTime: '2026-12-14T14:00:00Z', stage: 'PRE_MATCH' }]);
    await done;
    expect(page.due()).toBe('PRE_MATCH aiscore:a 2026-12-14T14:00:00Z Arsenal v Chelsea (EPL)');
    done = page.loadDue();
    http.expectOne('/api/v1/watchlist/due?provider=gemini').flush([]);
    await done;
    expect(page.due()).toBe('NOTHING_DUE');
    http.verify();
  });
});

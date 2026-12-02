import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Parlay } from '../core/models';
import { CopyService } from '../shared/copy';
import { pickText } from '../shared/format';
import { ParlaysPage } from './parlays';

const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ') ?? '';
const page = (data: Parlay[]) => ({ data, meta: { page: 0, size: 25, totalElements: data.length, totalPages: 1 } });
const future = new Date(Date.now() + 2 * 3_600_000).toISOString();

const aiParlay: Parlay = {
  id: 'p1', createdAt: '2026-12-02T10:00:00Z', stake: 50, closesAt: future, open: true, totalOdds: 2.08,
  result: 'PENDING', payout: null, profit: null,
  legs: [
    { kind: 'AI', legId: 'l1', pickId: null, predictionId: null, matchId: 'm1', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
      league: 'Premier League', startTime: '2026-12-02T19:45:00Z', market: 'DC', pick: '1X', line: null, lineDisplay: null,
      price: 1.3, stage: 'PRE_MATCH', basis: 'FULL_MATCH', probability: null, result: 'PENDING' },
    { kind: 'AI', legId: 'l2', pickId: null, predictionId: null, matchId: 'm2', homeTeam: 'Spurs', awayTeam: 'Leeds',
      league: 'Premier League', startTime: '2026-12-02T20:00:00Z', market: 'BTTS', pick: 'YES', line: null, lineDisplay: null,
      price: 1.6, stage: 'LIVE', basis: 'FULL_MATCH', probability: 0.81, result: 'PENDING' },
  ],
};

describe('ParlaysPage', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  /** Answers the page's list request once the resource has sent it. */
  async function list(data: Parlay[]) {
    TestBed.tick();
    http.expectOne(r => r.url === '/api/v1/parlays').flush(page(data));
    await new Promise(res => setTimeout(res));
  }

  async function render(data: Parlay[]) {
    const f = TestBed.createComponent(ParlaysPage);
    await list(data);
    f.detectChanges();
    return f;
  }

  it('Get prompt parlay opens an AI parlay with the stake, copies its prompt and reloads', async () => {
    const copy = vi.spyOn(TestBed.inject(CopyService), 'copy').mockResolvedValue(true);
    const f = await render([]);
    const stake = f.nativeElement.querySelector('[data-testid="ai-stake"]') as HTMLInputElement;
    stake.value = '50';
    stake.dispatchEvent(new Event('input'));
    (f.nativeElement.querySelector('[data-testid="get-parlay-prompt"]') as HTMLButtonElement).click();
    const req = http.expectOne(r => r.method === 'POST' && r.url === '/api/v1/parlays/ai');
    expect(req.request.body).toEqual({ stake: 50 });
    req.flush({ id: 'p9', closesAt: future, prompt: 'PROMPT p9' });
    expect(copy).toHaveBeenCalledWith('PROMPT p9', 'Parlay prompt', expect.anything());
    await list([]);
  });

  it('sends no stake when the field is empty', async () => {
    vi.spyOn(TestBed.inject(CopyService), 'copy').mockResolvedValue(true);
    const f = await render([]);
    (f.nativeElement.querySelector('[data-testid="get-parlay-prompt"]') as HTMLButtonElement).click();
    const req = http.expectOne(r => r.method === 'POST' && r.url === '/api/v1/parlays/ai');
    expect(req.request.body).toEqual({});
    req.flush({ id: 'p9', closesAt: future, prompt: 'x' });
    await list([]);
  });

  it('shows an open AI parlay, its legs without prediction links and a dash for a missing probability', async () => {
    const f = await render([aiParlay]);
    const card = text(f.nativeElement.querySelector('[data-testid="parlay"]'));
    expect(card).toContain('AI parlay');
    expect(card).toContain('Open until');
    expect(card).toContain('DC · 1X');
    expect(card).toContain('BTTS · YES');
    expect(card).toContain('81%');
    expect(card).toContain('—');
    expect(f.nativeElement.querySelector('[data-testid="parlay"] a')).toBeNull();
  });

  it('shows a closed one-leg AI parlay as void', async () => {
    const f = await render([{ ...aiParlay, open: false, closesAt: '2026-12-02T13:00:00Z', result: 'VOID', payout: 50, profit: 0,
      legs: [aiParlay.legs[0]] }]);
    const card = text(f.nativeElement.querySelector('[data-testid="parlay"]'));
    expect(card).not.toContain('Open until');
    expect(card).toContain('Void');
  });
});

describe('pickText for parlay markets', () => {
  it('names BTTS and double chance picks like 1X2', () => {
    expect(pickText('BTTS', 'YES')).toBe('BTTS · YES');
    expect(pickText('DC', '1X')).toBe('DC · 1X');
  });
});

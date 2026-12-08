import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LiveService } from '../core/live.service';
import { AiModel, PredictionRow } from '../core/models';
import { PendingSlate } from './pending-slate';

let http: HttpTestingController;
beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: LiveService, useValue: { refresh: new Subject<void>() } }],
  });
  http = TestBed.inject(HttpTestingController);
});
afterEach(() => http.verify({ ignoreCancelled: true }));

const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const row = (id: string, over: Partial<PredictionRow> = {}) => ({
  id, homeTeam: 'A', awayTeam: 'B', league: 'EPL', modelId: 'm1', modelName: 'gpt', startTime: new Date(Date.now() + 3 * 3_600_000).toISOString(),
  matchStatus: 'SCHEDULED', topPickMarket: 'AH', topPick: 'HOME', topPickLine: -0.5, topPickLineDisplay: null,
  topPickProbability: 0.55, topPickPrice: 1.9, settlementStatus: 'PENDING', counted: true, ...over,
}) as unknown as PredictionRow;
const model = { id: 'm1', wins: 20, losses: 10, settledPicks: 31, winRate: 0.6667, roi: 0.05 } as unknown as AiModel;

async function open(rows: PredictionRow[]) {
  const f = TestBed.createComponent(PendingSlate);
  f.componentRef.setInput('filters', { from: '2026-11-01T00:00:00Z', to: '2026-12-01T00:00:00Z', league: 'EPL', countPolicy: 'all' });
  f.detectChanges();
  TestBed.tick();
  const req = http.expectOne(r => r.url.endsWith('/predictions'));
  http.match(r => r.url.endsWith('/models')).forEach(r => r.flush([model]));
  req.flush({ data: rows, meta: { page: 0, size: 30, totalElements: rows.length, totalPages: 1 } });
  await f.whenStable();
  return { f, params: req.request.params };
}

describe('PendingSlate (F1, F2)', () => {
  it('asks for pending top picks by kick-off, without the prediction-date range', async () => {
    const { params } = await open([]);
    expect(params.get('result')).toBe('PENDING');
    expect(params.get('sort')).toBe('startTime,asc');
    expect(params.get('league')).toBe('EPL');
    expect(params.has('from')).toBe(false);
    expect(params.has('to')).toBe(false);
    expect(params.has('countPolicy')).toBe(false);
    expect(Date.parse(params.get('kickoffTo')!) - Date.parse(params.get('kickoffFrom')!)).toBe(50 * 3_600_000);
  });

  it('shows edge, price and the model record, and leaves superseded duplicates out', async () => {
    const { f } = await open([row('p1'), row('p2', { counted: false })]);
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(text(el.querySelector('[data-testid="slate-edge"]')!)).toBe('+4.5%');
    expect(text(el.querySelector('tbody tr')!)).toContain('66.7% · ROI +5.0%');
    expect(text(el.querySelector('tbody tr')!)).toMatch(/in 3h 0\dm/);
  });

  it('says plainly when nothing kicks off soon', async () => {
    const { f } = await open([]);
    expect(text(f.nativeElement)).toContain('No pending pick kicks off in the next 48 hours.');
  });
});

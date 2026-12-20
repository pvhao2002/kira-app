import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {AuthStore} from '../../core/auth';
import {ImportsPage} from './imports.page';

describe('ImportsPage', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthStore).user.set({id: 1, email: 'r@smartlife.test', role: 'REVIEWER', csrfToken: null});
  });

  afterEach(() => http.verify());

  async function previewWith(errors: {line: number; field: string; code: string}[]) {
    const fixture = TestBed.createComponent(ImportsPage);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const input = el.querySelector<HTMLInputElement>('[data-testid="import-file"]')!;
    Object.defineProperty(input, 'files', {value: [new File(['external_ref\n'], 'offers.csv', {type: 'text/csv'})]});
    input.dispatchEvent(new Event('change'));
    el.querySelector<HTMLButtonElement>('[data-testid="import-preview"]')!.click();
    const req = http.expectOne('/api/v1/admin/imports/preview');
    expect(req.request.body instanceof FormData).toBe(true);
    req.flush({batchId: 5, fileHash: 'ab', diff: [{line: 2, externalRef: 'o-1', action: 'CREATE'}], errors});
    await fixture.whenStable();
    return {fixture, el, commit: () => el.querySelector<HTMLButtonElement>('[data-testid="import-commit"]')!};
  }

  it('previewErrorsBlockCommitButton', async () => {
    const {el, commit} = await previewWith([{line: 3, field: 'price_vnd', code: 'INVALID'}]);
    expect(commit().disabled).toBe(true);
    expect(el.querySelector('[data-testid="import-errors"]')!.textContent).toContain('price_vnd');

    const clean = await previewWith([]);
    expect(clean.commit().disabled).toBe(false);
  });

  it('commitSendsIdempotencyKey', async () => {
    const {fixture, el, commit} = await previewWith([]);
    commit().click();
    const req = http.expectOne('/api/v1/admin/imports/5/commit');
    expect(req.request.method).toBe('POST');
    const key = req.request.headers.get('Idempotency-Key');
    expect(key).toBeTruthy();
    req.flush({batchId: 5, created: 1, updated: 0, unchanged: 0});
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="import-result"]')!.textContent).toContain('1');
    // The batch is committed: no second commit from this preview.
    expect(el.querySelector('[data-testid="import-commit"]')).toBeNull();
  });
});

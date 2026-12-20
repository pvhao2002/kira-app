import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {firstValueFrom} from 'rxjs';
import {ApiClient} from './api';

describe('ApiClient', () => {
  let api: ApiClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    api = TestBed.inject(ApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('sendsIfMatchFromLastEtag', async () => {
    const read = firstValueFrom(api.get('/admin/articles/7'));
    http.expectOne('/api/v1/admin/articles/7').flush({id: 7}, {headers: {ETag: '"3"'}});
    await read;

    const save = firstValueFrom(api.write('PATCH', '/admin/articles/7', {title: 'x'}, {etagOf: '/admin/articles/7'}));
    const patch = http.expectOne('/api/v1/admin/articles/7');
    expect(patch.request.headers.get('If-Match')).toBe('"3"');
    expect(patch.request.withCredentials).toBe(true);
    patch.flush({id: 7}, {headers: {ETag: '"4"'}});
    await save;

    // The write's own ETag is the next one sent: a second save does not conflict with itself.
    const again = firstValueFrom(api.write('POST', '/admin/articles/7/submit', {}, {etagOf: '/admin/articles/7', key: 'k'}));
    const submit = http.expectOne('/api/v1/admin/articles/7/submit');
    expect(submit.request.headers.get('If-Match')).toBe('"4"');
    submit.flush({id: 7});
    await again;
  });

  it('rowActionDoesNotMoveTheOpenFormsEtag', async () => {
    const read = firstValueFrom(api.get('/admin/synonyms/5'));
    http.expectOne('/api/v1/admin/synonyms/5').flush({id: 5}, {headers: {ETag: '"1"'}});
    await read;

    // A list row at v2 is toggled; its new ETag must not let the stale form (read at v1) save over v2.
    const toggle = firstValueFrom(api.write('POST', '/admin/synonyms/5/activate', {}, {version: 2}));
    const post = http.expectOne('/api/v1/admin/synonyms/5/activate');
    expect(post.request.headers.get('If-Match')).toBe('"2"');
    post.flush({id: 5}, {headers: {ETag: '"3"'}});
    await toggle;

    api.write('PATCH', '/admin/synonyms/5', {}, {etagOf: '/admin/synonyms/5'}).subscribe({error: () => undefined});
    expect(http.expectOne('/api/v1/admin/synonyms/5').request.headers.get('If-Match')).toBe('"1"');
  });

  it('reusesIdempotencyKeyOnRetryOfSameClick', async () => {
    vi.useFakeTimers();
    const key = api.newKey();
    const done = firstValueFrom(api.write('POST', '/admin/articles/7/publish', {}, {key}));

    const first = http.expectOne('/api/v1/admin/articles/7/publish');
    first.flush(null, {status: 503, statusText: 'Unavailable'});
    await vi.advanceTimersByTimeAsync(2000);

    const retry = http.expectOne('/api/v1/admin/articles/7/publish');
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    expect(first.request.headers.get('Idempotency-Key')).toBe(key);
    retry.flush({articleId: 7});
    await done;

    expect(api.newKey()).not.toBe(key); // the next click is a new action
  });

  it('never retries a write without an idempotency key', async () => {
    const status = firstValueFrom(api.write('POST', '/admin/articles', {title: 'x'})).then(() => 200, (e: {status: number}) => e.status);
    http.expectOne('/api/v1/admin/articles').flush(null, {status: 503, statusText: 'Unavailable'});
    expect(await status).toBe(503);
  });

  it('sends the XSRF cookie back as X-XSRF-TOKEN on writes', async () => {
    document.cookie = 'XSRF-TOKEN=abc; path=/';
    const done = firstValueFrom(api.write('POST', '/admin/auth/logout', {}));
    const req = http.expectOne('/api/v1/admin/auth/logout');
    expect(req.request.headers.get('X-XSRF-TOKEN')).toBe('abc');
    req.flush(null);
    await done;
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });
});

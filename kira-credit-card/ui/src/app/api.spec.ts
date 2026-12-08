import { Api, ApiError, SessionExpiredError } from './api';

function stubFetch(response: Response | Error) {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Api', () => {
  it('retries a failed catalog request and shares the first successful load', async () => {
    const fetchBanks = stubFetch(json([]));
    fetchBanks.mockRejectedValueOnce(new Error('offline'));
    const api = new Api();
    await expect(api.banks()).rejects.toBeInstanceOf(ApiError);
    const first = api.banks();
    expect(api.banks()).toBe(first);
    await expect(first).resolves.toEqual([]);
    await expect(api.banks()).resolves.toEqual([]);
    expect(fetchBanks).toHaveBeenCalledTimes(2);
    expect(fetchBanks.mock.calls[1][0]).toBe('/api/banks');
  });

  it('does not follow redirects, so an Access login page is never parsed as data', async () => {
    const fn = stubFetch(json([]));
    await new Api().list();
    expect(fn.mock.calls[0][1]).toMatchObject({ redirect: 'manual', credentials: 'same-origin' });
  });

  it('treats an opaque redirect as an expired session', async () => {
    stubFetch(Object.defineProperty(new Response(null, { status: 200 }), 'type', { value: 'opaqueredirect' }));
    await expect(new Api().list()).rejects.toBeInstanceOf(SessionExpiredError);
  });

  it('treats 401 as an expired session', async () => {
    stubFetch(json({ message: 'Chưa đăng nhập' }, 401));
    await expect(new Api().list()).rejects.toBeInstanceOf(SessionExpiredError);
  });

  it('treats an HTML answer as an expired session', async () => {
    stubFetch(new Response('<html>login</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    await expect(new Api().list()).rejects.toBeInstanceOf(SessionExpiredError);
  });

  it('passes the server message of a refused request', async () => {
    stubFetch(json({ message: 'Cần đúng 4 số cuối của thẻ' }, 400));
    await expect(new Api().create({ bank: 'A', last4: '1', statementDay: 1, dueDay: 2 }))
      .rejects.toEqual(new ApiError('Cần đúng 4 số cuối của thẻ'));
  });

  it('says the network is down when fetch fails', async () => {
    stubFetch(new TypeError('Failed to fetch'));
    await expect(new Api().list()).rejects.toEqual(new ApiError('Không có kết nối mạng'));
  });
});

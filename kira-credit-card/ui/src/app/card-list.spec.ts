import { TestBed } from '@angular/core/testing';
import { Api, SessionExpiredError } from './api';
import { CardList } from './card-list';
import { CardDto } from './models';
import { BANKS, FIXTURE } from './testing';

function fakeApi(cards: CardDto[]) {
  return {
    list: vi.fn(async () => cards),
    banks: vi.fn(async () => BANKS),
    markPaid: vi.fn(async () => undefined),
    unmarkPaid: vi.fn(async () => undefined),
  };
}

async function render(cards: CardDto[], api: Partial<ReturnType<typeof fakeApi>> = fakeApi(cards)) {
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  const fixture = TestBed.createComponent(CardList);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('CardList', () => {
  it('shows each card masked with its bank and state badge, in API order', async () => {
    const el = await render(FIXTURE);
    const rows = [...el.querySelectorAll('li')];
    expect(rows.map((r) => text(r.querySelector('.last4')))).toEqual(['•••• 0123', '•••• 5678', '•••• 9012']);
    expect(rows.map((r) => text(r.querySelector('.bank')))).toEqual(['Vietcombank', 'Techcombank', 'ACB']);
    expect(rows.map((r) => text(r.querySelector('.badge')))).toEqual(['Quá hạn', 'Chờ trả', 'Đã trả']);
  });

  it('describes the due date for each state', async () => {
    const el = await render(FIXTURE);
    const due = [...el.querySelectorAll('li .due')].map(text);
    expect(due).toEqual(['Hạn 05/12 · trễ 3 ngày', 'Hạn 25/12 · còn 17 ngày', 'Sao kê tới 05/01']);
  });

  it('says "hôm nay" on the due day', async () => {
    const today = { ...FIXTURE[1], current: { ...FIXTURE[1].current, daysLeft: 0 } };
    const el = await render([today]);
    expect(text(el.querySelector('li .due'))).toBe('Hạn 25/12 · hôm nay');
  });

  it('offers "Đã trả" only on unpaid cycles', async () => {
    const el = await render(FIXTURE);
    const rows = [...el.querySelectorAll('li')];
    expect(rows.map((r) => !!r.querySelector('button.pay'))).toEqual([true, true, false]);
  });

  it('lists an unpaid previous cycle with its own pay button', async () => {
    const card: CardDto = {
      ...FIXTURE[1],
      overdue: [{ cycleMonth: '2026-11', statementDate: '2026-11-05', dueDate: '2026-11-25', state: 'OVERDUE', daysLeft: -13 }],
    };
    const el = await render([card]);
    expect(text(el.querySelector('li .older'))).toContain('Kỳ 11/2026 chưa trả · trễ 13 ngày');
    expect(el.querySelectorAll('li button.pay').length).toBe(2);
  });

  it('shows the total number of cards and how many need attention', async () => {
    expect(text((await render(FIXTURE)).querySelector('header .summary'))).toBe('3 thẻ · 1 quá hạn · 1 chờ trả');
  });

  it('says everything is paid when nothing needs attention', async () => {
    expect(text((await render([FIXTURE[2]])).querySelector('header .summary'))).toBe('1 thẻ · Đã trả hết');
  });

  it('shows an empty state with an add button', async () => {
    const el = await render([]);
    expect(text(el.querySelector('header .summary'))).toBe('0 thẻ');
    expect(text(el.querySelector('.empty'))).toContain('Chưa có thẻ nào');
    expect(el.querySelector('.empty button')).not.toBeNull();
  });
});

describe('CardList older cycles', () => {
  it('labels an older bill that is due today', async () => {
    const card: CardDto = {
      ...FIXTURE[1],
      overdue: [{ cycleMonth: '2026-11', statementDate: '2026-11-05', dueDate: '2026-12-05', state: 'WAITING', daysLeft: 0 }],
    };
    const el = await render([card]);
    expect(text(el.querySelector('li .older span'))).toBe('Kỳ 11/2026 chưa trả · hạn hôm nay');
  });
});

describe('CardList freshness', () => {
  it('reloads when the installed app comes back to the foreground', async () => {
    const api = fakeApi(FIXTURE);
    await render(FIXTURE, api);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r));
    expect(api.list).toHaveBeenCalledTimes(2);
  });
});

describe('CardList actions', () => {
  it('groups cards by bank, counts each overdue card once, and keeps the group open after payment', async () => {
    const first = { ...FIXTURE[0], bankCode: 'VCB', cardName: 'Platinum', overdue: [FIXTURE[0].current] };
    const second = { ...FIXTURE[1], bank: 'Ngân hàng TMCP Ngoại Thương Việt Nam' };
    const third = { ...FIXTURE[2], id: 4, bank: 'Vietcombank', bankCode: 'VCB' };
    const api = fakeApi([first, FIXTURE[2], second, third]);
    api.list.mockResolvedValueOnce([first, FIXTURE[2], second, third])
      .mockResolvedValueOnce([{ ...first, overdue: [], current: { ...first.current, state: 'PAID' } }, FIXTURE[2], second, third]);
    const el = await render([], api);
    const stack = el.querySelector<HTMLButtonElement>('.stack')!;
    expect(stack.getAttribute('aria-expanded')).toBe('false');
    expect(text(stack)).toContain('3 thẻ · 1 quá hạn');
    expect(text(el.querySelector('.summary'))).toContain('4 thẻ');
    stack.click();
    await new Promise((r) => setTimeout(r));
    expect(text(el.querySelector('.stack-cards .bank'))).toBe('Platinum');
    el.querySelector<HTMLButtonElement>('.stack-cards button.pay')!.click();
    await new Promise((r) => setTimeout(r));
    expect(api.markPaid).toHaveBeenCalledWith(1, '2026-11');
    expect(stack.getAttribute('aria-expanded')).toBe('true');
    expect(text(stack)).not.toContain('quá hạn');
    expect(api.banks).toHaveBeenCalledTimes(1);
  });
  it('marks the cycle paid and reloads', async () => {
    const api = fakeApi(FIXTURE);
    const el = await render(FIXTURE, api);
    el.querySelector<HTMLButtonElement>('li button.pay')!.click();
    await new Promise((r) => setTimeout(r));
    expect(api.markPaid).toHaveBeenCalledWith(1, '2026-11');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('undoes a payment from the paid badge only after confirmation', async () => {
    const api = fakeApi(FIXTURE);
    const el = await render(FIXTURE, api);
    const badge = el.querySelectorAll('li')[2].querySelector<HTMLButtonElement>('button.badge')!;
    vi.stubGlobal('confirm', vi.fn(() => false));
    badge.click();
    await new Promise((r) => setTimeout(r));
    expect(api.unmarkPaid).not.toHaveBeenCalled();
    vi.stubGlobal('confirm', vi.fn(() => true));
    badge.click();
    await new Promise((r) => setTimeout(r));
    expect(api.unmarkPaid).toHaveBeenCalledWith(3, '2026-12');
  });

  it('asks to sign in again when the session has expired', async () => {
    const el = await render([], { list: vi.fn(async () => { throw new SessionExpiredError(); }) });
    expect(el.querySelector('header .summary')).toBeNull();
    expect(text(el.querySelector('.expired'))).toContain('Phiên đăng nhập hết hạn');
    expect(text(el.querySelector('.expired button'))).toBe('Đăng nhập lại');
  });

  it('shows the message when marking paid fails', async () => {
    const api = fakeApi(FIXTURE);
    api.markPaid.mockRejectedValueOnce(new Error('Kỳ sao kê không hợp lệ cho thẻ này'));
    const el = await render(FIXTURE, api);
    el.querySelector<HTMLButtonElement>('li button.pay')!.click();
    await new Promise((r) => setTimeout(r));
    TestBed.inject(Api); // keep the injector alive for the async handler
    await new Promise((r) => setTimeout(r));
    expect(text(el.querySelector('[role=alert]'))).toContain('Kỳ sao kê không hợp lệ cho thẻ này');
  });
});

afterEach(() => vi.unstubAllGlobals());

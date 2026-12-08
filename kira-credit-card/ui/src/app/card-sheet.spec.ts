import { TestBed } from '@angular/core/testing';
import { Api, SessionExpiredError } from './api';
import { CardSheet } from './card-sheet';
import { FIXTURE } from './testing';

function setup() {
  const api = { create: vi.fn(async () => FIXTURE[0]), update: vi.fn(async () => FIXTURE[0]), remove: vi.fn(async () => undefined) };
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  const fixture = TestBed.createComponent(CardSheet);
  const el = fixture.nativeElement as HTMLElement;
  const field = (name: string) => el.querySelector<HTMLInputElement>(`[name=${name}]`)!;
  const type = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const save = () => el.querySelector<HTMLButtonElement>('button[type=submit]')!;
  return { api, fixture, el, field, type, save };
}

describe('CardSheet', () => {
  it('asks for the last 4 digits with a numeric keypad', async () => {
    const { fixture, field } = setup();
    fixture.componentInstance.open(null);
    await fixture.whenStable();
    expect(field('last4').getAttribute('inputmode')).toBe('numeric');
    expect(field('last4').getAttribute('maxlength')).toBe('4');
  });

  it('enables save only when all four fields are valid, then creates the card', async () => {
    const { api, fixture, type, save } = setup();
    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.open(null);
    await fixture.whenStable();
    expect(save().disabled).toBe(true);
    await type('bank', ' Vietcombank ');
    await type('last4', '012');
    await type('statementDay', '5');
    await type('dueDay', '25');
    expect(save().disabled).toBe(true);
    await type('last4', '0123');
    expect(save().disabled).toBe(false);
    save().click();
    await fixture.whenStable();
    expect(api.create).toHaveBeenCalledWith({ bank: 'Vietcombank', last4: '0123', statementDay: 5, dueDay: 25 });
    expect(saved).toHaveBeenCalled();
  });

  it('rejects a day outside 1–31', async () => {
    const { fixture, type, save } = setup();
    fixture.componentInstance.open(null);
    await fixture.whenStable();
    await type('bank', 'ACB');
    await type('last4', '1234');
    await type('statementDay', '32');
    await type('dueDay', '10');
    expect(save().disabled).toBe(true);
  });

  it('prefills when editing and updates the card', async () => {
    const { api, fixture, field, save } = setup();
    fixture.componentInstance.open(FIXTURE[1]);
    await fixture.whenStable();
    expect(field('bank').value).toBe('Techcombank');
    expect(field('last4').value).toBe('5678');
    save().click();
    await fixture.whenStable();
    expect(api.update).toHaveBeenCalledWith(2, { bank: 'Techcombank', last4: '5678', statementDay: 5, dueDay: 25 });
  });

  it('deletes only after confirmation', async () => {
    const { api, fixture, el } = setup();
    fixture.componentInstance.open(FIXTURE[1]);
    await fixture.whenStable();
    const del = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Xoá thẻ'))!;
    vi.stubGlobal('confirm', vi.fn(() => false));
    del.click();
    await fixture.whenStable();
    expect(api.remove).not.toHaveBeenCalled();
    vi.stubGlobal('confirm', vi.fn(() => true));
    del.click();
    await fixture.whenStable();
    expect(api.remove).toHaveBeenCalledWith(2);
  });

  it('says the session expired when saving needs a new sign-in', async () => {
    const { api, fixture, el, save } = setup();
    api.update.mockRejectedValueOnce(new SessionExpiredError());
    fixture.componentInstance.open(FIXTURE[1]);
    await fixture.whenStable();
    save().click();
    await fixture.whenStable();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Phiên đăng nhập hết hạn');
  });

  it('shows the server message when saving fails', async () => {
    const { api, fixture, el, save } = setup();
    api.update.mockRejectedValueOnce(new Error('Tên ngân hàng cần từ 1 đến 60 ký tự'));
    fixture.componentInstance.open(FIXTURE[1]);
    await fixture.whenStable();
    save().click();
    await fixture.whenStable();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Tên ngân hàng cần từ 1 đến 60 ký tự');
  });
});

afterEach(() => vi.unstubAllGlobals());

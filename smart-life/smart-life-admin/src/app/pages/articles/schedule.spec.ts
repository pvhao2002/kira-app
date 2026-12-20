import {TestBed} from '@angular/core/testing';
import {ScheduleForm} from './schedule-form';

describe('ScheduleForm', () => {
  async function render(now: string) {
    const fixture = TestBed.createComponent(ScheduleForm);
    fixture.componentRef.setInput('now', new Date(now));
    await fixture.whenStable();
    return fixture;
  }

  async function type(fixture: Awaited<ReturnType<typeof render>>, value: string) {
    const input = fixture.nativeElement.querySelector('[data-testid="schedule-at"]') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  it('scheduleVnMidnightSendsUtc', async () => {
    const fixture = await render('2026-12-18T03:00:00Z');
    let sent = '';
    fixture.componentInstance.schedule.subscribe((v: string) => sent = v);

    await type(fixture, '2026-12-20T00:00'); // midnight in Hà Nội
    (fixture.nativeElement.querySelector('[data-testid="schedule-submit"]') as HTMLButtonElement).click();

    expect(sent).toBe('2026-12-19T17:00:00.000Z');
  });

  it('refuses a time that is not in the future', async () => {
    const fixture = await render('2026-12-18T03:00:00Z'); // 10:00 in Vietnam
    let sent = '';
    fixture.componentInstance.schedule.subscribe((v: string) => sent = v);

    await type(fixture, '2026-12-18T09:59');
    (fixture.nativeElement.querySelector('[data-testid="schedule-submit"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(sent).toBe('');
    expect(fixture.nativeElement.textContent).toContain('Giờ hẹn phải ở tương lai');
  });
});

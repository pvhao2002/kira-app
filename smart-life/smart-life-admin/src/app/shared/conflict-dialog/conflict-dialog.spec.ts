import {HttpErrorResponse} from '@angular/common/http';
import {TestBed} from '@angular/core/testing';
import {ConflictDialog} from './conflict-dialog';

describe('ConflictDialog', () => {
  const conflict = new HttpErrorResponse({
    status: 412,
    error: {
      status: 412, code: 'VERSION_CONFLICT', message: 'Dữ liệu đã thay đổi.',
      current: {version: 5, updatedAt: '2026-12-18T03:00:00Z', revision: {title: 'Đèn bàn học tốt nhất', updatedAt: '2026-12-18T03:00:00Z'}}
    }
  });

  it('conflict412ShowsServerVersion', async () => {
    const fixture = TestBed.createComponent(ConflictDialog);
    fixture.componentRef.setInput('error', conflict);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('Bài đã được người khác sửa');
    expect(el.querySelector('[data-testid="conflict-version"]')?.textContent).toContain('5');
    expect(el.textContent).toContain('Đèn bàn học tốt nhất');
    expect(el.textContent).toContain('10:00 18/12/2026'); // shown in Vietnam time

    let kept: number | undefined;
    fixture.componentInstance.overwrite.subscribe((v: number) => kept = v);
    el.querySelector<HTMLButtonElement>('[data-testid="conflict-overwrite"]')!.click();
    expect(kept).toBe(5);
  });

  it('shows nothing for other errors', async () => {
    const fixture = TestBed.createComponent(ConflictDialog);
    fixture.componentRef.setInput('error', new HttpErrorResponse({status: 422, error: {code: 'VALIDATION_FAILED', message: 'x'}}));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('người khác sửa');
  });
});

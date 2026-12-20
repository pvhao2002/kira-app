import {TestBed} from '@angular/core/testing';
import {ApproveDialog, CHECKLIST} from './approve-dialog';

describe('ApproveDialog', () => {
  it('approveDisabledUntilAllChecklistItemsTicked', async () => {
    const fixture = TestBed.createComponent(ApproveDialog);
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const approve = () => el.querySelector<HTMLButtonElement>('[data-testid="approve-confirm"]')!;
    const boxes = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

    expect(boxes.length).toBe(5);
    for (const box of boxes.slice(0, 4)) {
      box.click();
      await fixture.whenStable();
      expect(approve().disabled).toBe(true);
    }
    boxes[4].click();
    await fixture.whenStable();
    expect(approve().disabled).toBe(false);

    let sent: string[] = [];
    fixture.componentInstance.approve.subscribe((c: string[]) => sent = c);
    approve().click();
    expect(sent).toEqual(CHECKLIST.map(i => i.code));

    boxes[2].click(); // unticking one disables it again
    await fixture.whenStable();
    expect(approve().disabled).toBe(true);
  });
});

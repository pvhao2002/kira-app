import {TestBed} from '@angular/core/testing';
import {Confirm, ConfirmHost} from './confirm';

describe('Confirm', () => {
  function host() {
    const fixture = TestBed.createComponent(ConfirmHost);
    fixture.detectChanges();
    return {fixture, confirm: TestBed.inject(Confirm)};
  }

  it('resolves true when the action is pressed', async () => {
    const {fixture, confirm} = host();
    const answer = confirm.ask({title: 'Xoá vĩnh viễn 2 kỷ niệm?', action: 'Xoá vĩnh viễn', danger: true});
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Xoá vĩnh viễn 2 kỷ niệm?');
    el.querySelector<HTMLButtonElement>('.btn.primary')!.click();
    expect(await answer).toBe(true);
    fixture.detectChanges();
    expect(el.querySelector('.sheet')).toBeNull();
  });

  it('resolves false on Escape', async () => {
    const {fixture, confirm} = host();
    const answer = confirm.ask({title: 'Xoá nhóm?', action: 'Xoá nhóm'});
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    expect(await answer).toBe(false);
  });
});

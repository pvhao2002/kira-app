import {TestBed} from '@angular/core/testing';
import {VariantBand} from './variant-band';

describe('VariantBand', () => {
  async function render(band: {min: string; max: string; verifiedAt: string | null}) {
    const fixture = TestBed.createComponent(VariantBand);
    fixture.componentRef.setInput('band', band);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('bandMinAboveMaxShowsError', async () => {
    const el = await render({min: '500000', max: '400000', verifiedAt: null});
    expect(el.querySelector('[data-testid="band-error"]')!.textContent).toContain('Giá thấp nhất phải nhỏ hơn hoặc bằng giá cao nhất');
    const ok = await render({min: '400000', max: '500000', verifiedAt: null});
    expect(ok.querySelector('[data-testid="band-error"]')).toBeNull();
  });

  it('bandShowsVerifiedDateInVnTime', async () => {
    const el = await render({min: '1', max: '2', verifiedAt: '2026-12-18T17:30:00Z'});
    expect(el.querySelector('[data-testid="band-verified"]')!.textContent).toContain('00:30 19/12/2026');
  });
});

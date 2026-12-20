import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {OfferLinks} from './offer-links';

const link = (url: string, seq: number) => ({id: seq, offerId: 3, campaignId: 1, url, seq, state: 'ACTIVE', approvedBy: 1,
  startsAt: '2026-12-18T00:00:00Z', endsAt: null, version: 1});

describe('OfferLinks', () => {
  it('secretFieldsNeverRenderedAfterSave', async () => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OfferLinks);
    fixture.componentRef.setInput('offerId', 3);
    fixture.componentRef.setInput('canEdit', true);
    TestBed.tick(); // starts the resources; whenStable() would wait on their open requests
    const el: HTMLElement = fixture.nativeElement;
    const rendered = () => el.innerHTML + Array.from(el.querySelectorAll('input')).map(i => i.value).join(' ');

    http.expectOne('/api/v1/admin/campaigns').flush([{id: 1, code: 'DEFAULT', provider: 'manual', externalRef: null,
      startsAt: '2026-01-01T00:00:00Z', endsAt: null, enabled: true, version: 1}]);
    http.expectOne('/api/v1/admin/links?offerId=3').flush([link('shopee.vn/…ET11', 1)]); // the API masks it (LinkAdminController.masked)
    await fixture.whenStable();
    expect(rendered()).not.toContain('OLDSECRET11');
    expect(el.textContent).toContain('shopee.vn/…');

    const url = el.querySelector<HTMLInputElement>('[data-testid="link-url"]')!;
    url.value = 'https://shopee.vn/product/1/2?af_id=NEWSECRET99';
    url.dispatchEvent(new Event('input'));
    await fixture.whenStable(); // the browser renders between typing and the click
    el.querySelector<HTMLButtonElement>('[data-testid="link-save"]')!.click();
    const save = http.expectOne('/api/v1/admin/links');
    expect(save.request.body.url).toBe('https://shopee.vn/product/1/2?af_id=NEWSECRET99');
    save.flush(link('shopee.vn/…ET99', 2), {status: 201, statusText: 'Created'});
    TestBed.tick();
    http.expectOne('/api/v1/admin/links?offerId=3').flush([link('shopee.vn/…ET99', 2)]);
    await fixture.whenStable();

    // what the user typed leaves the input once saved
    expect(rendered()).not.toContain('NEWSECRET99');
    expect(rendered()).not.toContain('af_id');
    http.verify();
  });
});

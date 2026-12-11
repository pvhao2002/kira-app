import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module served to the browser
import { findLinks } from '../public/links.js';

const hrefs = (text: string) => findLinks(text).map((l: { href: string }) => l.href);

describe('findLinks', () => {
  it('keeps full http(s) links', () => {
    expect(hrefs('xem https://www.booking.com/hotel/vn/pine-hill.html nhé')).toEqual(['https://www.booking.com/hotel/vn/pine-hill.html']);
  });

  it('detects links typed without a scheme', () => {
    expect(hrefs('ở www.dalattourist.vn hoặc foody.vn/da-lat')).toEqual(['https://www.dalattourist.vn', 'https://foody.vn/da-lat']);
    expect(hrefs('maps.app.goo.gl/abc123')).toEqual(['https://maps.app.goo.gl/abc123']);
  });

  it('drops sentence punctuation stuck to the end', () => {
    expect(hrefs('Đặt ở agoda.com.')).toEqual(['https://agoda.com']);
    expect(hrefs('(xem booking.com)')).toEqual(['https://booking.com']);
    expect(hrefs('https://vi.wikipedia.org/wiki/Đà_Lạt_(thành_phố)')).toEqual(['https://vi.wikipedia.org/wiki/Đà_Lạt_(thành_phố)']);
  });

  it('ignores emails, plain words and decimals', () => {
    expect(hrefs('mail kira@gmail.com, giá 1.500.000đ, tên file.txt')).toEqual([]);
  });

  it('reports where each link sits in the text', () => {
    expect(findLinks('a foody.vn b')).toEqual([{ index: 2, raw: 'foody.vn', href: 'https://foody.vn' }]);
  });
});

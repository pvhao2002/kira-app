import {TestBed} from '@angular/core/testing';
import {detectLang, LanguageService} from './language.service';

describe('detectLang', () => {
  it.each([
    [null, ['vi-VN', 'en-US'], 'vi'],
    [null, ['en-GB', 'vi'], 'en'],
    [null, ['fr-FR', 'vi-VN'], 'vi'],
    [null, ['ja', 'ko'], 'en'],
    [null, [], 'en'],
    ['en', ['vi-VN'], 'en'],
    ['xx', ['vi-VN'], 'vi'],
  ] as const)('saved %s + browser %j -> %s', (saved, preferred, expected) => {
    expect(detectLang(saved, preferred)).toBe(expected);
  });
});

describe('LanguageService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('switches text, remembers the choice and sets the document language', () => {
    const service = TestBed.inject(LanguageService);
    service.set('vi');
    TestBed.tick();

    expect(service.t({en: 'Skills', vi: 'Kỹ năng'})).toBe('Kỹ năng');
    expect(service.t('Docker')).toBe('Docker');
    expect(localStorage.getItem('kira.lang')).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
  });

  it('still works when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);

    const service = TestBed.inject(LanguageService);
    service.set('vi');

    expect(service.lang()).toBe('vi');
  });
});

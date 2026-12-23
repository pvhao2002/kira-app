import {effect, Injectable, signal} from '@angular/core';

export const LANGS = ['en', 'vi'] as const;
export type Lang = (typeof LANGS)[number];

/** Visible text. A plain string reads the same in every language (names, technologies). */
export type Text = string | Record<Lang, string>;

const STORAGE_KEY = 'kira.lang';

/** The saved choice wins, then the first supported browser language, then English. */
export function detectLang(saved: string | null, preferred: readonly string[]): Lang {
  return (
    [saved ?? '', ...preferred]
      .map((tag) => tag.toLowerCase().split('-')[0])
      .find((code): code is Lang => (LANGS as readonly string[]).includes(code)) ?? 'en'
  );
}

@Injectable({providedIn: 'root'})
export class LanguageService {
  private readonly current = signal(detectLang(readSaved(), navigator.languages));
  readonly lang = this.current.asReadonly();

  constructor() {
    effect(() => (document.documentElement.lang = this.lang()));
  }

  readonly t = (text: Text): string => (typeof text === 'string' ? text : text[this.lang()]);

  set(lang: Lang): void {
    this.current.set(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Storage can be blocked; the choice then lasts until the page is reloaded.
    }
  }
}

function readSaved(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

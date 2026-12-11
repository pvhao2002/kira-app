// Finds links in chat text, including ones typed without http:// (www.x.vn, foody.vn/da-lat). Pure, so it is unit-tested.
// ponytail: bare domains need a TLD from this list; add one here if a common site is missed.
const TLDS = 'vn|com|net|org|io|me|app|co|info|travel|asia|ly|gl|to|page|link|xyz|tv|us|uk|jp|kr|th|sg';
const LINK_RE = new RegExp(
  String.raw`(?<![@\w.\/])(?:https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|(?:[a-z0-9-]+\.)+(?:${TLDS})(?:[/?#][^\s<>"]*)?)(?![\w@])`,
  'gi',
);
// Sentence punctuation stuck to the end of a link ("xem foody.vn." or "(booking.com)") is not part of it,
// but a ")" that closes a "(" inside the URL is (Wikipedia-style links).
const PUNCT = `.,!?;:'"…]`;
const count = (s, ch) => s.split(ch).length - 1;

/** @returns {{ index: number, raw: string, href: string }[]} each link's position, its text, and an http(s) URL for it. */
export function findLinks(text) {
  const out = [];
  for (const m of String(text).matchAll(LINK_RE)) {
    let raw = m[0];
    for (;;) {
      const last = raw.at(-1);
      if (PUNCT.includes(last) || (last === ')' && count(raw, ')') > count(raw, '('))) raw = raw.slice(0, -1);
      else break;
    }
    if (!raw) continue;
    out.push({ index: m.index, raw, href: /^https?:\/\//i.test(raw) ? raw : `https://${raw}` });
  }
  return out;
}

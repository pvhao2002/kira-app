/** Only http(s) and same-site paths become links; anything else (javascript:, data:, //host, /\\host) is text. */
export function safeHref(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  if (/^https?:\/\/[^\s]+$/i.test(href)) return href;
  if (/^\/(?![/\\])[^\s]*$/.test(href)) return href;
  return null;
}

/** Commission-bearing hosts (SL_AFFILIATE_ALLOWED_HOSTS): such a link is an ad, wherever an editor puts it. */
export function isAffiliate(href: string): boolean {
  try {
    const h = new URL(href).hostname;
    return h === 'shopee.vn' || h.endsWith('.shopee.vn');
  } catch {
    return false;
  }
}

/**
 * Free-form JSON of a product's attributes or a variant's spec, typed as text.
 * ponytail: a raw JSON textarea; a key/value editor once editors fill these often.
 */
export function jsonText(v: unknown): string {
  return v == null ? '' : JSON.stringify(v, null, 2);
}

/** `{value}` for empty or valid JSON (empty → null), `{error}` otherwise. */
export function parseJson(text: string): {value?: unknown; error?: string} {
  if (!text.trim()) return {value: null};
  try {
    return {value: JSON.parse(text)};
  } catch {
    return {error: 'JSON không hợp lệ'};
  }
}

package com.kira.smartlife.discovery;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Vietnamese text normalization, applied identically when indexing and when searching (spec §8.2). Bump
 * {@link #VERSION} on any change: it is part of every document's content hash, so reconciliation rebuilds them.
 */
public final class VnNormalizer {

  public static final String VERSION = "vn-norm-1";

  private static final Pattern MARKS = Pattern.compile("\\p{M}+");
  /** A dot or comma survives only between digits (1.500.000, 1,5); a hyphen only between letters/digits (usb-c). */
  private static final Pattern LONE_PUNCT = Pattern.compile("(?<!\\d)[.,]|[.,](?!\\d)|(?<![\\p{L}\\d])-|-(?![\\p{L}\\d])");

  private VnNormalizer() {}

  /** NFC, lower case, anything but letters, digits and in-token . , - becomes a space, spaces collapsed. */
  public static String normalize(String s) {
    if (s == null) return "";
    String t = Normalizer.normalize(s, Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
    t = t.replaceAll("[^\\p{L}\\d.,-]+", " ");
    t = LONE_PUNCT.matcher(t).replaceAll(" ");
    return t.strip().replaceAll("\\s+", " ");
  }

  /**
   * Diacritics removed, đ → d. On {@link #normalize}d input the result has the same length (one char per char), so
   * spans found in the folded text cut the normalized text at the same offsets.
   */
  public static String fold(String s) {
    if (s == null) return "";
    StringBuilder out = new StringBuilder(s.length());
    for (int i = 0; i < s.length(); i++) {
      char c = s.charAt(i);
      if (c == 'đ') { out.append('d'); continue; }
      if (c == 'Đ') { out.append('d'); continue; }
      String base = MARKS.matcher(Normalizer.normalize(String.valueOf(c), Normalizer.Form.NFD)).replaceAll("");
      out.append(base.length() == 1 ? Character.toLowerCase(base.charAt(0)) : c);
    }
    return out.toString();
  }

  public static boolean hasDiacritics(String token) {
    return !fold(token).equals(token.toLowerCase(Locale.ROOT));
  }

  /** Typed with accents → kept, so it matches only the same accented word; typed without → folded (spec §8.3 B). */
  public static String toLexicalToken(String token) {
    return hasDiacritics(token) ? token : fold(token);
  }
}

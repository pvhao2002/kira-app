package com.kira.smartlife.discovery;

import com.kira.smartlife.common.DomainException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/**
 * Reads price bounds, model codes, colors, stock and gift intent out of a Vietnamese query (spec §8.1, §8.3 A).
 * Words follow the FTS accent rule: "duoi 500k" and "dưới 500k" read the same, but "tủ" is never "từ" and "đèn" is
 * never "đến". Units and numbers are read on the folded text. What is left goes to the FTS.
 * "dưới" = upper bound excluded, "không quá" = included, "trên" = lower bound excluded, "từ" = included,
 * "khoảng/tầm" = soft preference only. A bare number is money only right after a price word.
 */
public final class QueryParser {

  public static final int MAX_LENGTH = 200;

  private enum Bound { BELOW, AT_MOST, ABOVE, FROM, ABOUT }

  /** Price words as written with accents, longest first so "không quá" wins over a lone word. */
  private static final List<Map.Entry<List<String>, Bound>> PRICE_WORDS = List.of(
      Map.entry(List.of("không", "quá"), Bound.AT_MOST), Map.entry(List.of("tối", "đa"), Bound.AT_MOST),
      Map.entry(List.of("nhỏ", "hơn"), Bound.BELOW), Map.entry(List.of("lớn", "hơn"), Bound.ABOVE),
      Map.entry(List.of("dưới"), Bound.BELOW), Map.entry(List.of("trên"), Bound.ABOVE),
      Map.entry(List.of("từ"), Bound.FROM), Map.entry(List.of("khoảng"), Bound.ABOUT),
      Map.entry(List.of("tầm"), Bound.ABOUT));
  private static final List<String> RANGE_JOINERS = List.of("đến", "tới", "-");
  /** Below this a bare "4k" is more likely a spec (4K screen) than a budget. */
  private static final BigDecimal MIN_BARE_PRICE = BigDecimal.valueOf(10_000);
  private static final Map<String, BigDecimal> UNITS = Map.of(
      "k", BigDecimal.valueOf(1_000), "nghin", BigDecimal.valueOf(1_000), "ngan", BigDecimal.valueOf(1_000),
      "tr", BigDecimal.valueOf(1_000_000), "trieu", BigDecimal.valueOf(1_000_000),
      "d", BigDecimal.ONE, "vnd", BigDecimal.ONE, "dong", BigDecimal.ONE);
  /** Colors only as typed with accents: unaccented "den"/"trang" are also "đèn"/"trang" (page). */
  private static final Set<String> COLORS = Set.of("trắng", "đen", "hồng", "xanh", "đỏ", "xám", "bạc", "vàng", "tím", "nâu");

  private static final Pattern TR_FRACTION = Pattern.compile("(\\d+)tr(\\d+)");
  private static final Pattern NUMBER_UNIT = Pattern.compile("(\\d+(?:[.,]\\d+)*)(k|nghin|ngan|trieu|tr|vnd|dong|d)?");
  private static final Pattern GROUPED = Pattern.compile("\\d{1,3}(?:[.,]\\d{3})+");
  private static final Pattern DIMENSION = Pattern.compile("\\d+m\\d*|\\d+(?:cm|mm|inch)");
  private static final Set<String> LENGTH_UNITS = Set.of("cm", "mm", "m", "inch");
  private static final Pattern MODEL_CODE = Pattern.compile("(?=[a-z\\d-]*[a-z])(?=[a-z\\d-]*\\d)[a-z\\d-]{3,}");

  private QueryParser() {}

  /** {@code number} times {@code unit} (null when no unit was written) gives {@code value}. */
  private record Money(BigDecimal value, int tokens, boolean explicit, BigDecimal number, BigDecimal unit) {}

  public static ParsedQuery parse(String q) {
    String raw = q == null ? "" : java.text.Normalizer.normalize(q.strip(), java.text.Normalizer.Form.NFC);
    if (raw.length() > MAX_LENGTH) {
      throw new DomainException(HttpStatus.BAD_REQUEST, "QUERY_TOO_LONG", "Từ khóa tối đa 200 ký tự.");
    }
    String norm = VnNormalizer.normalize(raw);
    String[] n = norm.isEmpty() ? new String[0] : norm.split(" ");
    String[] f = VnNormalizer.fold(norm).split(" ", -1);

    BigDecimal min = null, max = null, soft = null;
    boolean minEx = false, maxEx = false, inStock = false;
    Set<ParsedQuery.Intent> intents = EnumSet.noneOf(ParsedQuery.Intent.class);
    Set<String> notes = new LinkedHashSet<>();
    Map<String, String> attrs = new LinkedHashMap<>();
    boolean[] price = new boolean[n.length];
    boolean[] used = new boolean[n.length];

    for (int i = 0; i < n.length; i++) {
      if (used[i]) continue;
      Map.Entry<List<String>, Bound> word = priceWord(n, i);
      if (word != null) {
        int at = i + word.getKey().size();
        Money m = money(f, at, true);
        if (m != null) {
          int end = at + m.tokens();
          switch (word.getValue()) {
            case BELOW -> { max = m.value(); maxEx = true; }
            case AT_MOST -> { max = m.value(); maxEx = false; }
            case ABOVE -> { min = m.value(); minEx = true; }
            case ABOUT -> soft = m.value();
            case FROM -> {
              min = m.value();
              minEx = false;
              String joiner = end < n.length ? n[end] : "";
              if (RANGE_JOINERS.stream().anyMatch(j -> same(joiner, j))) {
                Money to = money(f, end + 1, true);
                if (to != null) {
                  if (!m.explicit() && to.unit() != null) min = m.number().multiply(to.unit()); // "từ 1 đến 2 triệu"
                  max = to.value();
                  maxEx = false;
                  end = end + 1 + to.tokens();
                }
              }
            }
          }
          mark(price, used, i, end);
          i = end - 1;
          continue;
        }
      }
      Money bare = money(f, i, false);
      if (bare != null && bare.value().compareTo(MIN_BARE_PRICE) >= 0) { // "tai nghe 500k": a price with no word is a soft preference
        soft = bare.value();
        mark(price, used, i, i + bare.tokens());
        i += bare.tokens() - 1;
        continue;
      }
      if (DIMENSION.matcher(f[i]).matches()
          || (f[i].matches("\\d+([.,]\\d+)?") && i + 1 < f.length && LENGTH_UNITS.contains(f[i + 1]))) {
        notes.add("DIMENSION_HINT"); // never read as money; stays in the text for FTS and semantic
        used[i] = true;
        if (!DIMENSION.matcher(f[i]).matches()) used[++i] = true;
        continue;
      }
      if (same(n[i], "còn") && i + 1 < n.length && same(n[i + 1], "hàng")) {
        inStock = true;
        used[i] = used[i + 1] = true;
        i++;
        continue;
      }
      if (COLORS.contains(n[i])) {
        attrs.putIfAbsent("color", n[i]);
        used[i] = true;
        continue;
      }
      if (n[i].equals("quà") || n[i].equals("tặng")) {
        intents.add(ParsedQuery.Intent.GIFT);
        used[i] = true;
      }
    }

    if (min != null && max != null) {
      int c = min.compareTo(max);
      if (c > 0 || (c == 0 && (minEx || maxEx))) {
        throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PRICE_RANGE",
            "Khoảng giá không hợp lệ: giá thấp nhất lớn hơn giá cao nhất.");
      }
    }

    Set<String> lexical = new LinkedHashSet<>();
    List<String> codes = new ArrayList<>();
    List<String> semantic = new ArrayList<>();
    for (int i = 0; i < n.length; i++) {
      if (!price[i]) semantic.add(n[i]);
      if (used[i]) continue;
      lexical.add(VnNormalizer.toLexicalToken(n[i]));
      if (MODEL_CODE.matcher(f[i]).matches() && !DIMENSION.matcher(f[i]).matches() && !codes.contains(f[i])) {
        codes.add(f[i]);
      }
    }
    return new ParsedQuery(raw, List.copyOf(lexical), String.join(" ", semantic), min, minEx, max, maxEx, soft,
        List.copyOf(codes), Set.copyOf(intents), List.copyOf(notes), Map.copyOf(attrs), inStock);
  }

  private static void mark(boolean[] price, boolean[] used, int from, int to) {
    for (int k = from; k < to; k++) price[k] = used[k] = true;
  }

  private static Map.Entry<List<String>, Bound> priceWord(String[] n, int i) {
    for (Map.Entry<List<String>, Bound> e : PRICE_WORDS) {
      List<String> w = e.getKey();
      if (i + w.size() > n.length) continue;
      boolean all = true;
      for (int k = 0; k < w.size() && all; k++) all = same(n[i + k], w.get(k));
      if (all) return e;
    }
    return null;
  }

  /** The FTS accent rule: a typed accent must match exactly; an unaccented token matches the folded word. */
  static boolean same(String token, String word) {
    return token.equals(word) || (!VnNormalizer.hasDiacritics(token) && token.equals(VnNormalizer.fold(word)));
  }

  /**
   * Money at token i: "500k", "1tr5", "1,5tr", "1,5 triệu", "500 nghìn", "500.000đ", "1.500.000". After a price word
   * a bare number counts too, and one under 1000 means thousands ("dưới 500" = 500.000đ).
   */
  private static Money money(String[] f, int i, boolean afterPriceWord) {
    if (i >= f.length) return null;
    Matcher tr = TR_FRACTION.matcher(f[i]);
    if (tr.matches()) {
      BigDecimal v = new BigDecimal(tr.group(1) + "." + tr.group(2)).multiply(UNITS.get("tr"));
      return new Money(v.setScale(0, RoundingMode.HALF_UP), 1, true, null, UNITS.get("tr"));
    }
    Matcher m = NUMBER_UNIT.matcher(f[i]);
    if (!m.matches()) return null;
    String digits = m.group(1);
    String unit = m.group(2);
    int tokens = 1;
    if (unit == null && i + 1 < f.length && UNITS.containsKey(f[i + 1])) {
      unit = f[i + 1];
      tokens = 2;
    }
    if (unit == null && i + 1 < f.length && LENGTH_UNITS.contains(f[i + 1])) return null; // "trên 60 cm"
    BigDecimal number;
    boolean grouped = GROUPED.matcher(digits).matches();
    if (grouped) {
      number = new BigDecimal(digits.replaceAll("[.,]", ""));
    } else if (digits.chars().filter(c -> c == '.' || c == ',').count() <= 1) {
      number = new BigDecimal(digits.replace(',', '.'));
    } else {
      return null;
    }
    if (unit == null && !grouped && !afterPriceWord) return null;
    BigDecimal v = number.multiply(unit == null ? BigDecimal.ONE : UNITS.get(unit));
    if (unit == null && !grouped && v.compareTo(BigDecimal.valueOf(1_000)) < 0) v = v.multiply(UNITS.get("k"));
    return new Money(v.setScale(0, RoundingMode.HALF_UP), tokens, unit != null || grouped, number,
        unit == null ? null : UNITS.get(unit));
  }
}

package com.kira.smartlife.discovery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.kira.smartlife.common.DomainException;
import java.math.BigDecimal;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class QueryParserTest {

  private static BigDecimal vnd(long v) {
    return BigDecimal.valueOf(v);
  }

  @Test
  void giftUnder500kIsExclusiveCapAndLeavesTheFts() {
    ParsedQuery q = QueryParser.parse("quà cho bạn gái thích công nghệ dưới 500k");
    assertThat(q.maxPrice()).isEqualByComparingTo(vnd(500_000));
    assertThat(q.maxExclusive()).isTrue();
    assertThat(q.minPrice()).isNull();
    assertThat(q.intents()).contains(ParsedQuery.Intent.GIFT);
    assertThat(q.lexicalTokens()).contains("bạn", "gái", "công", "nghệ").doesNotContain("dưới", "500k", "duoi");
    assertThat(q.semanticText()).isEqualTo("quà cho bạn gái thích công nghệ");
  }

  @Test
  void fromToIsInclusiveBothEnds() {
    ParsedQuery q = QueryParser.parse("tai nghe từ 300k đến 1,5 triệu");
    assertThat(q.minPrice()).isEqualByComparingTo(vnd(300_000));
    assertThat(q.minExclusive()).isFalse();
    assertThat(q.maxPrice()).isEqualByComparingTo(vnd(1_500_000));
    assertThat(q.maxExclusive()).isFalse();
    assertThat(q.lexicalTokens()).containsExactly("tai", "nghe");
  }

  @Test
  void aboveIsExclusiveFloor() {
    ParsedQuery q = QueryParser.parse("tai nghe trên 300k");
    assertThat(q.minPrice()).isEqualByComparingTo(vnd(300_000));
    assertThat(q.minExclusive()).isTrue();
    assertThat(q.maxPrice()).isNull();
  }

  @Test
  void atMostIsInclusiveCap() {
    ParsedQuery q = QueryParser.parse("quạt không quá 500.000đ");
    assertThat(q.maxPrice()).isEqualByComparingTo(vnd(500_000));
    assertThat(q.maxExclusive()).isFalse();
    assertThat(q.lexicalTokens()).containsExactly("quạt");
  }

  @Test
  void aboutIsSoftOnly() {
    ParsedQuery q = QueryParser.parse("khoảng 500k");
    assertThat(q.softPrice()).isEqualByComparingTo(vnd(500_000));
    assertThat(q.maxPrice()).isNull();
    assertThat(q.minPrice()).isNull();
  }

  @Test
  void modelCodeAndDimensionsAreNotPrices() {
    assertThat(QueryParser.parse("Logitech G304").modelCodes()).containsExactly("g304");
    ParsedQuery dim = QueryParser.parse("bàn dài 1m2 sâu 60 cm");
    assertThat(dim.maxPrice()).isNull();
    assertThat(dim.minPrice()).isNull();
    assertThat(dim.softPrice()).isNull();
    assertThat(dim.notes()).contains("DIMENSION_HINT");
    assertThat(dim.modelCodes()).isEmpty();
  }

  @ParameterizedTest
  @ValueSource(strings = {"1.5tr", "1,5tr", "1tr5", "1.500.000", "1,5 triệu", "1500k", "1.500.000đ"})
  void moneyFormsOf1500000(String money) {
    assertThat(QueryParser.parse("dưới " + money).maxPrice()).isEqualByComparingTo(vnd(1_500_000));
  }

  @ParameterizedTest
  @ValueSource(strings = {"500 nghìn", "500 ngàn", "500k", "500.000", "500000đ"})
  void moneyFormsOf500000(String money) {
    assertThat(QueryParser.parse("dưới " + money).maxPrice()).isEqualByComparingTo(vnd(500_000));
  }

  @Test
  void unaccentedPriceWordsWork() {
    ParsedQuery q = QueryParser.parse("ban phim co duoi 500k");
    assertThat(q.maxPrice()).isEqualByComparingTo(vnd(500_000));
    assertThat(q.maxExclusive()).isTrue();
    assertThat(q.lexicalTokens()).containsExactly("ban", "phim", "co");
  }

  @Test
  void colorAndInStockBecomeFilters() {
    ParsedQuery q = QueryParser.parse("chuột trắng còn hàng dưới 500k");
    assertThat(q.variantAttrs()).containsEntry("color", "trắng");
    assertThat(q.inStock()).isTrue();
    assertThat(q.lexicalTokens()).containsExactly("chuột");
  }

  @Test
  void invertedRangeIs422() {
    assertThatThrownBy(() -> QueryParser.parse("từ 2 triệu đến 1 triệu"))
        .isInstanceOfSatisfying(DomainException.class, e -> {
          assertThat(e.status()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
          assertThat(e.code()).isEqualTo("INVALID_PRICE_RANGE");
        });
  }

  @Test
  void over200CharsIs400() {
    assertThatThrownBy(() -> QueryParser.parse("a".repeat(201)))
        .isInstanceOfSatisfying(DomainException.class, e -> {
          assertThat(e.status()).isEqualTo(HttpStatus.BAD_REQUEST);
          assertThat(e.code()).isEqualTo("QUERY_TOO_LONG");
        });
    assertThat(QueryParser.parse("  " + "a".repeat(200) + "  ").rawTrimmed()).hasSize(200);
  }
  @Test
  void accentedWordsThatFoldToPriceWordsAreNotPriceWords() {
    ParsedQuery tu = QueryParser.parse("tủ 2 cánh");
    assertThat(tu.minPrice()).isNull();
    assertThat(tu.lexicalTokens()).contains("tủ", "cánh");
    ParsedQuery joiner = QueryParser.parse("quạt từ 200k đèn 3 màu");
    assertThat(joiner.minPrice()).isEqualByComparingTo(vnd(200_000));
    assertThat(joiner.maxPrice()).isNull();
    assertThat(QueryParser.parse("tấm lót chuột").softPrice()).isNull();
    assertThat(QueryParser.parse("tu 300k den 500k").maxPrice()).isEqualByComparingTo(vnd(500_000));
  }

  @Test
  void dimensionAfterPriceWordStaysADimension() {
    ParsedQuery q = QueryParser.parse("bàn rộng trên 60 cm");
    assertThat(q.minPrice()).isNull();
    assertThat(q.notes()).contains("DIMENSION_HINT");
    assertThat(QueryParser.parse("thảm dưới 2 m").maxPrice()).isNull();
  }

  @Test
  void rangeLowerBoundTakesTheUpperUnit() {
    ParsedQuery q = QueryParser.parse("tai nghe từ 1 đến 2 triệu");
    assertThat(q.minPrice()).isEqualByComparingTo(vnd(1_000_000));
    assertThat(q.maxPrice()).isEqualByComparingTo(vnd(2_000_000));
    assertThat(QueryParser.parse("từ 1,5 đến 3tr").minPrice()).isEqualByComparingTo(vnd(1_500_000));
  }

  @Test
  void smallBareAmountIsNotASoftPrice() {
    ParsedQuery q = QueryParser.parse("tivi 4k dưới 10tr");
    assertThat(q.softPrice()).isNull();
    assertThat(q.lexicalTokens()).contains("4k");
    assertThat(q.maxPrice()).isEqualByComparingTo(vnd(10_000_000));
  }

  @Test
  void lengthIsMeasuredAfterNfc() {
    String nfd = java.text.Normalizer.normalize("ữ".repeat(150), java.text.Normalizer.Form.NFD);
    assertThat(nfd.length()).isGreaterThan(200);
    assertThat(QueryParser.parse(nfd).rawTrimmed()).hasSize(150);
  }
}

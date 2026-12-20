package com.kira.smartlife.discovery;

import static org.assertj.core.api.Assertions.assertThat;

import java.text.Normalizer;
import org.junit.jupiter.api.Test;

class VnNormalizerTest {

  @Test
  void foldsDiacriticsAndD() {
    assertThat(VnNormalizer.fold("bàn phím cơ")).isEqualTo("ban phim co");
    assertThat(VnNormalizer.fold("Đèn")).isEqualTo("den");
  }

  @Test
  void nfdInputGivesNfcOutput() {
    String nfd = Normalizer.normalize("Bàn  Phím", Normalizer.Form.NFD);
    assertThat(VnNormalizer.normalize(nfd)).isEqualTo("bàn phím");
  }

  @Test
  void keepsCodesAndHyphenatedTokens() {
    assertThat(VnNormalizer.normalize("Cáp USB-C, chuột G304!")).isEqualTo("cáp usb-c chuột g304");
  }

  @Test
  void lexicalTokenKeepsAccentsOnlyWhenTyped() {
    assertThat(VnNormalizer.toLexicalToken("bạn")).isEqualTo("bạn");
    assertThat(VnNormalizer.toLexicalToken("ban")).isEqualTo("ban");
    assertThat(VnNormalizer.toLexicalToken("đen")).isEqualTo("đen");
    assertThat(VnNormalizer.hasDiacritics("đen")).isTrue();
    assertThat(VnNormalizer.hasDiacritics("g304")).isFalse();
  }
}

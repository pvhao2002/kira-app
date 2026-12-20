package com.kira.smartlife.editorial;

import static org.assertj.core.api.Assertions.assertThat;

import com.kira.smartlife.support.PostgresTestBase;
import java.text.Normalizer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class SlugServiceTest extends PostgresTestBase {

  @Autowired SlugService slugs;

  @Test
  void vietnameseTitlesFoldToAscii() {
    assertThat(SlugService.slugify("Đèn bàn LED chống cận")).isEqualTo("den-ban-led-chong-can");
    assertThat(SlugService.slugify("Bàn phím   cơ!!")).isEqualTo("ban-phim-co");
    assertThat(SlugService.slugify("  --Ổ cắm thông minh 2026--  ")).isEqualTo("o-cam-thong-minh-2026");
  }

  @Test
  void nfdTitleGivesSameSlugAsNfc() {
    String nfc = Normalizer.normalize("Bàn gấp gỗ mini", Normalizer.Form.NFC);
    String nfd = Normalizer.normalize("Bàn gấp gỗ mini", Normalizer.Form.NFD);
    assertThat(nfd).isNotEqualTo(nfc);
    assertThat(SlugService.slugify(nfd)).isEqualTo(SlugService.slugify(nfc)).isEqualTo("ban-gap-go-mini");
  }

  @Test
  void duplicateSlugGetsSuffix() {
    jdbc.sql("DELETE FROM product WHERE slug LIKE 'den-ban%' AND id >= 10000").update();
    jdbc.sql("INSERT INTO product (slug, name) VALUES ('den-ban', 'Đèn bàn')").update();
    assertThat(slugs.uniqueSlug("product", "Đèn bàn")).isEqualTo("den-ban-2");
    jdbc.sql("INSERT INTO product (slug, name) VALUES ('den-ban-2', 'Đèn bàn')").update();
    assertThat(slugs.uniqueSlug("product", "Đèn bàn")).isEqualTo("den-ban-3");
    assertThat(slugs.uniqueSlug("article", "Đèn bàn")).isEqualTo("den-ban"); // separate namespace
  }
}

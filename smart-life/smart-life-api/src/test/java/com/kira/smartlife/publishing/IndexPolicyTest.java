package com.kira.smartlife.publishing;

import static org.assertj.core.api.Assertions.assertThat;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.jdbc.Sql;

@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_METHOD)
class IndexPolicyTest extends PostgresTestBase {

  @Autowired IndexPolicy policy;

  private static final String LONG_TEXT = "Đèn sáng đều ".repeat(60); // 180 words

  private void describe(long productId, String text, boolean verified) {
    jdbc.sql("UPDATE product SET description = ?, verified_at = CASE WHEN ? THEN now() END WHERE id = ?")
        .params(text, verified, productId).update();
  }

  @Test
  void categoryWithTwoArticlesNotIndexable() {
    assertThat(policy.categoryIndexable(11)).isFalse(); // 301 and 302
    jdbc.sql("UPDATE article SET state = 'PUBLISHED', published_revision_id = 703 WHERE id = 303").update();
    assertThat(policy.categoryIndexable(11)).isTrue();
  }

  @Test
  void productWithoutArticleReferenceNotIndexable() {
    describe(101, LONG_TEXT, true);
    describe(102, LONG_TEXT, true);
    assertThat(policy.productIndexable(101)).isTrue();
    assertThat(policy.productIndexable(102)).isFalse(); // no published article points at it
  }

  @Test
  void productWithShortEditorialTextNotIndexable() {
    describe(101, "Đèn tốt.", true);
    assertThat(policy.productIndexable(101)).isFalse();
    describe(101, LONG_TEXT, false);
    assertThat(policy.productIndexable(101)).isFalse(); // specs not verified
  }
}

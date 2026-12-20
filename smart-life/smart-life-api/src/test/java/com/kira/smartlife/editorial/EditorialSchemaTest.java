package com.kira.smartlife.editorial;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.jdbc.Sql;

@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class EditorialSchemaTest extends PostgresTestBase {

  long articleId;
  long revisionId;
  long campaignId;

  @BeforeEach
  void article() {
    long author = jdbc.sql("INSERT INTO author_profile (slug, display_name) VALUES (?, 'Tác giả') RETURNING id")
        .param("tg-" + System.nanoTime()).query(Long.class).single();
    articleId = jdbc.sql("INSERT INTO article (slug, type, author_id) VALUES (?, 'GUIDE', ?) RETURNING id")
        .params("bv-" + System.nanoTime(), author).query(Long.class).single();
    revisionId = jdbc.sql("""
            INSERT INTO article_revision (article_id, seq, title, created_by) VALUES (?, 1, 'Bài', ?) RETURNING id""")
        .params(articleId, createUser("ed-" + System.nanoTime() + "@x.vn", "EDITOR")).query(Long.class).single();
    campaignId = jdbc.sql("SELECT id FROM campaign WHERE code = 'DEFAULT'").query(Long.class).single();
  }

  private void placement(long productId, Long variantId) {
    jdbc.sql("""
            INSERT INTO placement (revision_id, article_id, block_id, position, product_id, variant_id, campaign_id)
            VALUES (?, ?, 'b', 0, ?, ?, ?)""").params(revisionId, articleId, productId, variantId, campaignId).update();
  }

  @Test
  void placementVariantMustBelongToProduct() {
    assertThatThrownBy(() -> placement(101, 202L)).isInstanceOf(DataIntegrityViolationException.class);
    assertThatCode(() -> placement(101, 201L)).doesNotThrowAnyException();
  }

  @Test
  void publishedPointerMustBeOwnRevision() {
    long other = jdbc.sql("INSERT INTO article (slug, type, author_id) SELECT ?, 'GUIDE', author_id FROM article WHERE id = ?"
        + " RETURNING id").params("khac-" + System.nanoTime(), articleId).query(Long.class).single();
    assertThatThrownBy(() -> jdbc.sql("UPDATE article SET published_revision_id = ? WHERE id = ?")
        .params(revisionId, other).update()).isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void approvedRevisionContentCannotChange() {
    jdbc.sql("UPDATE article_revision SET workflow_state = 'APPROVED' WHERE id = ?").param(revisionId).update();
    assertThatThrownBy(() -> jdbc.sql("UPDATE article_revision SET title = 'Đổi' WHERE id = ?").param(revisionId)
        .update()).isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void collectionItemNeedsReasonAndUniqueRank() {
    long c = jdbc.sql("INSERT INTO collection (slug, title) VALUES (?, 'BST') RETURNING id")
        .param("bst-" + System.nanoTime()).query(Long.class).single();
    jdbc.sql("INSERT INTO collection_item (collection_id, product_id, reason, rank) VALUES (?, 101, 'Tốt', 1)").param(c)
        .update();
    assertThatThrownBy(() -> jdbc.sql(
        "INSERT INTO collection_item (collection_id, product_id, reason, rank) VALUES (?, 102, 'Ổn', 1)").param(c)
        .update()).isInstanceOf(DataIntegrityViolationException.class);
    assertThatThrownBy(() -> jdbc.sql(
        "INSERT INTO collection_item (collection_id, product_id, reason, rank) VALUES (?, 102, ' ', 2)").param(c)
        .update()).isInstanceOf(DataIntegrityViolationException.class);
  }
}

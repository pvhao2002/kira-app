package com.kira.smartlife.publishing;

import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Spec §10.3: thin pages get {@code noindex, follow}. */
@Component
public class IndexPolicy {

  static final int MIN_HUB_ARTICLES = 3;
  static final int MIN_PRODUCT_WORDS = 150;

  private final JdbcClient jdbc;

  public IndexPolicy(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public boolean categoryIndexable(long categoryId) {
    return jdbc.sql("""
            SELECT count(*) FROM article a JOIN content_category cc ON cc.article_id = a.id
             WHERE cc.category_id = ? AND a.state = 'PUBLISHED'""")
        .param(categoryId).query(Long.class).single() >= MIN_HUB_ARTICLES;
  }

  /** Own editorial text (description, limitations, reasons to pick) ≥ 150 words, verified specs, and a live article. */
  public boolean productIndexable(long productId) {
    var row = jdbc.sql("""
            SELECT p.verified_at IS NOT NULL AS verified,
                   EXISTS (SELECT 1 FROM placement pl JOIN article a ON a.published_revision_id = pl.revision_id
                            WHERE pl.product_id = p.id AND a.state = 'PUBLISHED') AS referenced,
                   concat_ws(' ', p.description, p.limitations,
                             (SELECT string_agg(ci.reason, ' ') FROM collection_item ci WHERE ci.product_id = p.id)) AS text
              FROM product p WHERE p.id = ?""")
        .param(productId).query().singleRow();
    return (Boolean) row.get("verified") && (Boolean) row.get("referenced")
        && words((String) row.get("text")) >= MIN_PRODUCT_WORDS;
  }

  static int words(String text) {
    String t = text == null ? "" : text.strip();
    return t.isEmpty() ? 0 : List.of(t.split("\\s+")).size();
  }
}

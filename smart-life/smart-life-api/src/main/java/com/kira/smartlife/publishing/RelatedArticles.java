package com.kira.smartlife.publishing;

import com.kira.smartlife.publishing.dto.PublicDtos.ArticleSummary;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Latest published articles in the same primary category. Optional content: the caller survives its failure. */
@Component
public class RelatedArticles {

  static final int LIMIT = 4;

  private final JdbcClient jdbc;

  public RelatedArticles(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public List<ArticleSummary> forArticle(long articleId, long categoryId) {
    return jdbc.sql(PublicQueries.SUMMARY + """
             JOIN content_category cc ON cc.article_id = a.id AND cc.category_id = ?
            WHERE a.state = 'PUBLISHED' AND a.id <> ?
            ORDER BY a.published_at DESC, a.id DESC LIMIT ?""")
        .params(categoryId, articleId, LIMIT).query(PublicQueries::summary).list();
  }
}

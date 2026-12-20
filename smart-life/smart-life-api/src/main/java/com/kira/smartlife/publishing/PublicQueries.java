package com.kira.smartlife.publishing;

import com.kira.smartlife.publishing.dto.PublicDtos.ArticleSummary;
import java.sql.ResultSet;
import java.sql.SQLException;

/** SQL shared by the public readers. Every list of articles starts from the live revision of a PUBLISHED article. */
final class PublicQueries {

  private PublicQueries() {}

  /** Append joins and a WHERE that includes {@code a.state = 'PUBLISHED'}. */
  static final String SUMMARY = """
      SELECT a.slug, r.title, r.summary, a.published_at
        FROM article a JOIN article_revision r ON r.id = a.published_revision_id
      """;

  static ArticleSummary summary(ResultSet rs, int row) throws SQLException {
    return new ArticleSummary(rs.getString("slug"), rs.getString("title"), rs.getString("summary"),
        rs.getTimestamp("published_at").toInstant());
  }
}

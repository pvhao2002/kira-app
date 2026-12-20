package com.kira.smartlife.editorial;

import com.kira.smartlife.common.DomainException;
import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** ASCII slugs from Vietnamese titles, unique per entity type, and redirects when a public path changes. */
@Service
public class SlugService {

  public static final String PATTERN = "^[a-z0-9]+(-[a-z0-9]+)*$";
  static final int MAX = 120;
  /** Entity type → table. Only these names ever reach SQL. */
  private static final Map<String, String> TABLES = Map.of("article", "article", "product", "product",
      "category", "category", "collection", "collection", "author", "author_profile");

  private final JdbcClient jdbc;

  public SlugService(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** NFD then drop combining marks, with đ → d (it has no decomposition), then hyphenate. */
  public static String slugify(String title) {
    if (title == null) {
      return "";
    }
    String s = Normalizer.normalize(title, Normalizer.Form.NFD).replaceAll("\\p{M}+", "")
        .replace('đ', 'd').replace('Đ', 'D').toLowerCase(Locale.ROOT)
        .replaceAll("[^a-z0-9]+", "-").replaceAll("(^-+|-+$)", "");
    if (s.length() > MAX) {
      s = s.substring(0, MAX).replaceAll("-+$", "");
    }
    return s;
  }

  public String uniqueSlug(String entityType, String title) {
    String table = TABLES.get(entityType);
    if (table == null) {
      throw new IllegalArgumentException("Unknown slug namespace: " + entityType);
    }
    String base = slugify(title);
    if (base.isEmpty()) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "SLUG_EMPTY", "Tiêu đề cần có chữ hoặc số.");
    }
    String candidate = base;
    for (int n = 2; taken(table, candidate); n++) {
      String suffix = "-" + n;
      candidate = (base.length() + suffix.length() > MAX ? base.substring(0, MAX - suffix.length()) : base) + suffix;
    }
    return candidate;
  }

  private boolean taken(String table, String slug) {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM " + table + " WHERE slug = ?)").param(slug).query(Boolean.class)
        .single();
  }

  /**
   * Records {@code oldPath → newPath}. Existing redirects into {@code oldPath} are pointed straight at
   * {@code newPath} (no chains), and one leaving {@code newPath} is dropped since the path is live again (no loops).
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public void redirect(String oldPath, String newPath, long actorId) {
    if (oldPath.equals(newPath)) {
      return;
    }
    jdbc.sql("DELETE FROM slug_redirect WHERE old_path = ?").param(newPath).update();
    jdbc.sql("UPDATE slug_redirect SET new_path = ? WHERE new_path = ?").params(newPath, oldPath).update();
    jdbc.sql("""
            INSERT INTO slug_redirect (old_path, new_path, created_by) VALUES (?, ?, ?)
            ON CONFLICT (old_path) DO UPDATE SET new_path = excluded.new_path""")
        .params(oldPath, newPath, actorId).update();
  }
}

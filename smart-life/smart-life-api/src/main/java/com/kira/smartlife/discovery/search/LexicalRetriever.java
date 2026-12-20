package com.kira.smartlife.discovery.search;

import com.kira.smartlife.catalog.BestOffer;
import com.kira.smartlife.catalog.EligibilityFilter;
import com.kira.smartlife.catalog.OfferEligibility;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * The keyword branch (spec §8.3 B): exact model code, then weighted FTS over accented + folded terms (synonyms
 * already expanded into {@code alts}), then trigram on the folded title when asked. Every row is re-checked against
 * the entity's own public state, so a hidden item is gone before the outbox catches up (§8.2.5).
 */
@Component
public class LexicalRetriever {

  /** At most this many ranked candidates per group (§8.3 F); one more is read to know there were more. */
  public static final int CAP = 200;
  private static final double TRIGRAM_MIN = 0.5;

  /**
   * What to match. {@code alts}: lexical tokens and synonym phrases, OR-ed. {@code typo}: the text for the trigram
   * fallback, compared with the accented title when {@code accented} (so bạn never matches bàn), else the folded one.
   * {@code browse}: no text at all, so every public product that passes the filters is a candidate.
   */
  public record Terms(List<String> alts, List<String> codes, String typo, boolean accented, boolean trigram,
                      boolean browse) {}

  public record ProductHit(int tier, boolean titleMatch, String slug, String name, String variantCode,
                           BestOffer offer) {}

  public record DocHit(int tier, boolean titleMatch, long id, String slug, String title, String summary,
                       java.time.Instant publishedAt) {}

  private final JdbcClient jdbc;
  private final OfferEligibility eligibility;

  public LexicalRetriever(JdbcClient jdbc, OfferEligibility eligibility) {
    this.jdbc = jdbc;
    this.eligibility = eligibility;
  }

  public List<ProductHit> products(Terms t, EligibilityFilter f, Long categoryId, String sort) {
    OfferEligibility.SqlFragment frag = eligibility.lateral(f);
    Map<String, Object> params = params(t, categoryId);
    params.putAll(frag.params());
    String price = "coalesce(bo.price_vnd, bo.band_min)";
    String order = switch (sort) {
      case "price_asc" -> price + " ASC NULLS LAST, p.id";
      case "price_desc" -> price + " DESC NULLS LAST, p.id";
      default -> "h.tier, h.score DESC, p.id";
    };
    String sql = head(t, "PRODUCT") + """
        SELECT h.tier, h.title_match, p.id AS product_id, p.slug, p.name,
               (SELECT v.code FROM variant v WHERE v.id = bo.variant_id) AS variant_code, bo.*
          FROM hits h
          JOIN product p ON p.id = h.id AND p.visibility = 'PUBLIC'
          JOIN LATERAL %s bo ON true
         WHERE (CAST(:cat AS bigint) IS NULL OR EXISTS (SELECT 1 FROM product_category pc
                 WHERE pc.product_id = p.id AND pc.category_id IN (SELECT id FROM subtree)))
         ORDER BY %s
         LIMIT %d""".formatted(frag.sql(), order, CAP + 1);
    return jdbc.sql(sql).params(params).query((rs, n) -> new ProductHit(rs.getInt("tier"),
        rs.getBoolean("title_match"), rs.getString("slug"), rs.getString("name"), rs.getString("variant_code"),
        OfferEligibility.map(rs, n))).list();
  }

  public List<DocHit> articles(Terms t, Long categoryId) {
    String sql = head(t, "ARTICLE") + """
        SELECT h.tier, h.title_match, a.id, a.slug, r.title, r.summary, a.published_at
          FROM hits h
          JOIN article a ON a.id = h.id AND a.state = 'PUBLISHED'
          JOIN article_revision r ON r.id = a.published_revision_id
         WHERE (CAST(:cat AS bigint) IS NULL OR EXISTS (SELECT 1 FROM content_category cc
                 WHERE cc.article_id = a.id AND cc.category_id IN (SELECT id FROM subtree)))
         ORDER BY h.tier, h.score DESC, a.id
         LIMIT %d""".formatted(CAP + 1);
    return docs(sql, params(t, categoryId));
  }

  public List<DocHit> collections(Terms t) {
    String sql = head(t, "COLLECTION") + """
        SELECT h.tier, h.title_match, c.id, c.slug, c.title, c.intro AS summary, NULL::timestamptz AS published_at
          FROM hits h
          JOIN collection c ON c.id = h.id AND c.state = 'PUBLIC'
         ORDER BY h.tier, h.score DESC, c.id
         LIMIT %d""".formatted(CAP + 1);
    return docs(sql, params(t, null));
  }

  private List<DocHit> docs(String sql, Map<String, Object> params) {
    return jdbc.sql(sql).params(params).query((rs, n) -> new DocHit(rs.getInt("tier"), rs.getBoolean("title_match"),
        rs.getLong("id"), rs.getString("slug"), rs.getString("title"), rs.getString("summary"),
        rs.getTimestamp("published_at") == null ? null : rs.getTimestamp("published_at").toInstant())).list();
  }

  private static Map<String, Object> params(Terms t, Long categoryId) {
    Map<String, Object> p = new HashMap<>();
    p.put("alts", t.alts().toArray(String[]::new));
    p.put("codes", t.codes().toArray(String[]::new));
    p.put("typo", t.typo());
    p.put("cat", categoryId);
    return p;
  }

  /**
   * CTEs subtree (category and its descendants), q (the tsquery: each alternative through plainto/phraseto, so user
   * text is never parsed as tsquery syntax) and hits (tier 0 exact code, 1 FTS, 2 trigram, 3 browse).
   */
  private static String head(Terms t, String type) {
    String exact = t.codes().isEmpty() ? "false" : """
        EXISTS (SELECT 1 FROM unnest(CAST(:codes AS text[])) c
                 WHERE (' ' || d.model_norm || ' ') LIKE '% ' || c || ' %')""";
    String fts = t.alts().isEmpty() ? "false" : "d.terms @@ q.ts";
    String similarity = "word_similarity(:typo, " + (t.accented() ? "d.title_norm" : "d.title_fold") + ")";
    // ponytail: the >= test scans public rows (fallback only, under 3 hits); switch to `<%` with
    // SET LOCAL pg_trgm.word_similarity_threshold to use the gin_trgm index when the catalog passes ~50k docs.
    String trgm = t.trigram() ? similarity + " >= " + TRIGRAM_MIN : "false";
    String browse = t.browse() && type.equals("PRODUCT") ? "true" : "false";
    return """
        WITH RECURSIVE subtree(id) AS (
          SELECT CAST(:cat AS bigint)
          UNION SELECT c.id FROM category c JOIN subtree s ON c.parent_id = s.id WHERE c.enabled
        ),
        q AS (
          SELECT to_tsquery('simple', coalesce((SELECT string_agg('(' || x || ')', ' | ')
            FROM (SELECT CASE WHEN a LIKE '%% %%' THEN phraseto_tsquery('simple', a)::text
                              ELSE plainto_tsquery('simple', a)::text END AS x
                    FROM unnest(CAST(:alts AS text[])) a) s
           WHERE x <> ''), '')) AS ts
        ),
        hits AS (
          SELECT d.entity_id AS id,
                 CASE WHEN %1$s THEN 0 WHEN %2$s THEN 1 WHEN %3$s THEN 2 ELSE 3 END AS tier,
                 CASE WHEN %2$s THEN ts_rank(d.terms, q.ts)
                      WHEN %3$s THEN %6$s ELSE 0 END AS score,
                 (%2$s AND to_tsvector('simple', d.title_norm || ' ' || d.title_fold) @@ q.ts) AS title_match
            FROM search_document d CROSS JOIN q
           WHERE d.is_public AND d.entity_type = '%5$s' AND (%1$s OR %2$s OR %3$s OR %4$s)
        )
        """.formatted(exact, fts, trgm, browse, type, similarity);
  }
}

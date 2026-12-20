package com.kira.smartlife.discovery.index;

import com.kira.smartlife.discovery.VnNormalizer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Builds the search document of one entity from what the public sees (spec §8.2): the product's name, brand, code,
 * category, variant labels and specs, verified attributes and editorial text; the published revision's title,
 * summary and headings; the collection's title, intro and item reasons. Never prices, URLs or commissions.
 * A document is rewritten only by a newer source version, or by the same version with different content.
 */
@Component
public class SearchDocumentProjector {

  public static final String PRODUCT = "PRODUCT";
  public static final String ARTICLE = "ARTICLE";
  public static final String COLLECTION = "COLLECTION";

  /** What to store; folds and hash are derived. Text fields are already {@link VnNormalizer#normalize}d. */
  public record Doc(String entityType, long entityId, String titleNorm, String bodyNorm, String modelNorm,
                    String semanticText, long sourceVersion, boolean isPublic) {}

  private final JdbcClient jdbc;

  public SearchDocumentProjector(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Reads the entity now and writes its document; a non-public entity only hides an existing one. */
  public void project(String type, long id) {
    Doc d = switch (type) {
      case PRODUCT -> product(id);
      case ARTICLE -> article(id);
      case COLLECTION -> collection(id);
      default -> throw new IllegalArgumentException("Unknown entity type");
    };
    if (d == null) {
      jdbc.sql("UPDATE search_document SET is_public = false WHERE entity_type = ? AND entity_id = ?")
          .params(type, id).update(); // the row is gone: nothing public can point at it
    } else if (d.isPublic()) {
      upsert(d);
    } else {
      jdbc.sql("""
              UPDATE search_document SET is_public = false, source_version = ?
               WHERE entity_type = ? AND entity_id = ? AND source_version <= ?""")
          .params(d.sourceVersion(), type, id, d.sourceVersion()).update();
    }
  }

  /** Insert, or overwrite only with a newer version (or the same version carrying different content). */
  public void upsert(Doc d) {
    String titleFold = VnNormalizer.fold(d.titleNorm());
    String bodyFold = VnNormalizer.fold(d.bodyNorm());
    jdbc.sql("""
            INSERT INTO search_document (entity_type, entity_id, title_norm, title_fold, body_norm, body_fold,
                                         model_norm, semantic_text, content_hash, source_version, is_public)
            VALUES (:type, :id, :title, :titleFold, :body, :bodyFold, :model, :semantic, :hash, :version, :public)
            ON CONFLICT (entity_type, entity_id) DO UPDATE SET
              title_norm = EXCLUDED.title_norm, title_fold = EXCLUDED.title_fold,
              body_norm = EXCLUDED.body_norm, body_fold = EXCLUDED.body_fold, model_norm = EXCLUDED.model_norm,
              semantic_text = EXCLUDED.semantic_text, content_hash = EXCLUDED.content_hash,
              source_version = EXCLUDED.source_version, is_public = EXCLUDED.is_public
            WHERE search_document.source_version < EXCLUDED.source_version
               OR (search_document.source_version = EXCLUDED.source_version
                   AND (search_document.content_hash <> EXCLUDED.content_hash
                        OR search_document.is_public <> EXCLUDED.is_public))""")
        .param("type", d.entityType()).param("id", d.entityId()).param("title", d.titleNorm())
        .param("titleFold", titleFold).param("body", d.bodyNorm()).param("bodyFold", bodyFold)
        .param("model", d.modelNorm()).param("semantic", d.semanticText()).param("hash", hash(d.semanticText()))
        .param("version", d.sourceVersion()).param("public", d.isPublic())
        .update();
  }

  /** sha256(normalizer version | semantic text): a normalizer change rebuilds every document (spec §8.2.4). */
  static String hash(String semanticText) {
    try {
      byte[] h = MessageDigest.getInstance("SHA-256")
          .digest((VnNormalizer.VERSION + "|" + semanticText).getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(h);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private Doc product(long id) {
    return jdbc.sql("""
            SELECT p.name, p.brand, p.model_code, p.description, p.limitations, p.visibility = 'PUBLIC' AS public,
                   p.version,
                   (SELECT string_agg(c.name, ' ' ORDER BY c.id) FROM product_category pc
                      JOIN category c ON c.id = pc.category_id WHERE pc.product_id = p.id) AS categories,
                   (SELECT string_agg(concat_ws(' ', v.label,
                            (SELECT string_agg(s.value, ' ' ORDER BY s.key) FROM jsonb_each_text(%1$s) s)), ' '
                            ORDER BY v.id)
                      FROM variant v WHERE v.product_id = p.id AND v.enabled) AS variants,
                   (SELECT string_agg(a.value, ' ' ORDER BY a.key) FROM jsonb_each_text(%2$s) a) AS attrs
              FROM product p WHERE p.id = ?""".formatted(object("v.spec_json"), object("p.attributes")))
        .param(id).query().listOfRows().stream().findFirst().map(r -> {
          String title = VnNormalizer.normalize((String) r.get("name"));
          String body = join(r, "description", "limitations", "categories", "variants", "attrs");
          String model = join(r, "brand", "model_code");
          return new Doc(PRODUCT, id, title, body, model, semantic(title, model, body),
              ((Number) r.get("version")).longValue(), (Boolean) r.get("public"));
        }).orElse(null);
  }

  private Doc article(long id) {
    return jdbc.sql("""
            SELECT a.state = 'PUBLISHED' AS public, a.version, r.title, r.summary,
                   (SELECT string_agg(b ->> 'text', ' ' ORDER BY n) FROM jsonb_array_elements(r.blocks_json)
                      WITH ORDINALITY AS e(b, n) WHERE b ->> 'type' = 'heading') AS headings
              FROM article a LEFT JOIN article_revision r ON r.id = a.published_revision_id
             WHERE a.id = ?""")
        .param(id).query().listOfRows().stream().findFirst().map(r -> {
          boolean pub = (Boolean) r.get("public") && r.get("title") != null;
          String title = VnNormalizer.normalize(Objects.toString(r.get("title"), ""));
          String body = join(r, "summary", "headings");
          return new Doc(ARTICLE, id, title, body, "", semantic(title, "", body),
              ((Number) r.get("version")).longValue(), pub);
        }).orElse(null);
  }

  private Doc collection(long id) {
    return jdbc.sql("""
            SELECT c.title, c.intro, c.state = 'PUBLIC' AS public, c.version,
                   (SELECT string_agg(i.reason, ' ' ORDER BY i.rank) FROM collection_item i
                     WHERE i.collection_id = c.id) AS reasons
              FROM collection c WHERE c.id = ?""")
        .param(id).query().listOfRows().stream().findFirst().map(r -> {
          String title = VnNormalizer.normalize((String) r.get("title"));
          String body = join(r, "intro", "reasons");
          return new Doc(COLLECTION, id, title, body, "", semantic(title, "", body),
              ((Number) r.get("version")).longValue(), (Boolean) r.get("public"));
        }).orElse(null);
  }

  /** Rows from before Jsonb.write mapped JSON null hold jsonb null, which jsonb_each_text rejects. */
  private static String object(String col) {
    return "CASE WHEN jsonb_typeof(" + col + ") = 'object' THEN " + col + " END";
  }

  private static String join(Map<String, Object> row, String... cols) {
    return VnNormalizer.normalize(Stream.of(cols).map(row::get).filter(Objects::nonNull).map(Object::toString)
        .collect(Collectors.joining(" ")));
  }

  private static String semantic(String title, String model, String body) {
    return Stream.of(title, model, body).filter(s -> !s.isEmpty()).collect(Collectors.joining(" "));
  }
}

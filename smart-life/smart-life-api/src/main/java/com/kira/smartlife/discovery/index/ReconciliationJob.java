package com.kira.smartlife.discovery.index;

import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Nightly repair of the search index (spec §8.2.5): adds documents for public entities that have none, hides
 * documents whose entity is no longer public, rewrites those whose content drifted. Also the first backfill.
 * ponytail: reprojects every candidate, fine for a P0 catalog of thousands; compare hashes in SQL past that.
 */
@Component
public class ReconciliationJob {

  private static final Logger log = LoggerFactory.getLogger(ReconciliationJob.class);

  public record Report(int missing, int orphans, int rewritten) {}

  private record State(boolean isPublic, String hash) {}

  private static final Map<String, String> PUBLIC_IDS = Map.of(
      SearchDocumentProjector.PRODUCT, "SELECT id FROM product WHERE visibility = 'PUBLIC'",
      SearchDocumentProjector.ARTICLE, "SELECT id FROM article WHERE state = 'PUBLISHED'",
      SearchDocumentProjector.COLLECTION, "SELECT id FROM collection WHERE state = 'PUBLIC'");

  private final JdbcClient jdbc;
  private final SearchDocumentProjector projector;

  public ReconciliationJob(JdbcClient jdbc, SearchDocumentProjector projector) {
    this.jdbc = jdbc;
    this.projector = projector;
  }

  @Scheduled(cron = "0 30 2 * * *", zone = "Asia/Ho_Chi_Minh")
  public void nightly() {
    Report r = run();
    log.info("Search reconciliation: missing={} orphans={} rewritten={}", r.missing(), r.orphans(), r.rewritten());
  }

  public Report run() {
    int missing = 0, orphans = 0, rewritten = 0;
    for (var e : PUBLIC_IDS.entrySet()) {
      String type = e.getKey();
      List<Long> ids = jdbc.sql(e.getValue() + " UNION SELECT entity_id FROM search_document"
          + " WHERE entity_type = ? AND is_public").param(type).query(Long.class).list();
      for (long id : ids) {
        State before = state(type, id);
        projector.project(type, id);
        State after = state(type, id);
        boolean wasPublic = before != null && before.isPublic();
        boolean isPublic = after != null && after.isPublic();
        if (!wasPublic && isPublic) missing++;
        else if (wasPublic && !isPublic) orphans++;
        else if (wasPublic && !before.hash().equals(after.hash())) rewritten++;
      }
    }
    return new Report(missing, orphans, rewritten);
  }

  private State state(String type, long id) {
    return jdbc.sql("SELECT is_public, content_hash FROM search_document WHERE entity_type = ? AND entity_id = ?")
        .params(type, id).query((rs, n) -> new State(rs.getBoolean(1), rs.getString(2))).optional().orElse(null);
  }
}

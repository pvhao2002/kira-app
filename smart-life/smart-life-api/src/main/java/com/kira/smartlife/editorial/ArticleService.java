package com.kira.smartlife.editorial;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.ApiError;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.common.Jsonb;
import com.kira.smartlife.editorial.ArticleWorkflow.Action;
import com.kira.smartlife.editorial.blocks.Block;
import com.kira.smartlife.editorial.blocks.BlockValidator;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.identity.Role;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Articles and their revisions (spec §4.2). The article row holds the public lifecycle and the ETag version; every
 * save and workflow step locks it, checks If-Match and bumps the version, so writers are serialized per article.
 */
@Service
public class ArticleService {

  public static final String PUBLIC_PREFIX = "/bai-viet/";
  private static final String NO_HTML = "[^<>]*";
  private static final TypeReference<List<Block>> BLOCK_LIST = new TypeReference<>() {};

  public record Seo(@Size(max = 70) @Pattern(regexp = NO_HTML) String title,
                    @Size(max = 170) @Pattern(regexp = NO_HTML) String description, Long ogImageMediaId) {}

  public record ArticleWrite(@Size(max = 120) @Pattern(regexp = SlugService.PATTERN) String slug,
                             @NotBlank @Size(max = 200) @Pattern(regexp = NO_HTML) String title,
                             @NotNull @Pattern(regexp = "GUIDE|LIST") String type, @NotNull Long authorId,
                             @Size(max = 500) @Pattern(regexp = NO_HTML) String summary, JsonNode blocks,
                             @Valid Seo seo, Long primaryCategoryId, List<Long> categoryIds) {}

  public record ActionBody(Long revisionId, @Size(max = 500) String reason, List<String> checklist,
                           OffsetDateTime scheduledAt) {}

  public record RevisionDto(long id, int seq, String workflowState, String title, String summary, JsonNode blocks,
                            JsonNode seo, Instant scheduledAt, JsonNode reviewChecklist, Long reviewerId,
                            Instant reviewedAt, Instant updatedAt) {}

  public record ArticleDto(long id, String slug, String type, long authorId, String state, Long publishedRevisionId,
                           Instant firstPublishedAt, Instant publishedAt, Long primaryCategoryId,
                           List<Long> categoryIds, long version, RevisionDto revision) {}

  public record PublishResult(long articleId, long revisionId, long version, Instant publishedAt,
                              String propagationStatus) {}

  private record Locked(long id, String slug, String state, long version, Instant firstPublishedAt,
                        Long publishedRevisionId) {}

  private final JdbcClient jdbc;
  private final Jsonb jsonb;
  private final ObjectMapper json;
  private final BlockValidator blocks;
  private final SlugService slugs;
  private final AuditLog audit;
  private final OutboxWriter outbox;
  private final Clock clock;

  public ArticleService(JdbcClient jdbc, Jsonb jsonb, ObjectMapper json, BlockValidator blocks, SlugService slugs,
                        AuditLog audit, OutboxWriter outbox, Clock clock) {
    this.jdbc = jdbc;
    this.jsonb = jsonb;
    this.json = json;
    this.blocks = blocks;
    this.slugs = slugs;
    this.audit = audit;
    this.outbox = outbox;
    this.clock = clock;
  }

  // ---- content ----

  @Transactional
  public ArticleDto create(ArticleWrite body, CurrentActor actor) {
    String content = canonicalBlocks(body.blocks());
    checkOgImage(body.seo());
    String slug = body.slug() != null ? body.slug() : slugs.uniqueSlug("article", body.title());
    long id = jdbc.sql("INSERT INTO article (slug, type, author_id) VALUES (?, ?, ?) RETURNING id")
        .params(slug, body.type(), body.authorId()).query(Long.class).single();
    insertRevision(id, 1, body.title(), body.summary(), content, jsonb.write(body.seo()), actor.id());
    writeCategories(id, body);
    ArticleDto after = find(id);
    audit.record(actor.id(), "CREATE", "ARTICLE", id, null, after);
    return after;
  }

  /** Edits the latest revision while it is a draft; otherwise starts a new draft (reviewed content never changes). */
  @Transactional
  public ArticleDto update(long id, long expectedVersion, ArticleWrite body, CurrentActor actor) {
    Locked a = lock(id, expectedVersion);
    ArticleDto before = find(id);
    String content = canonicalBlocks(body.blocks());
    checkOgImage(body.seo());
    guardLiveFields(a, before, body, actor);
    RevisionDto latest = before.revision();
    if (latest.workflowState().equals("DRAFT")) {
      jdbc.sql("""
              UPDATE article_revision SET title = ?, summary = ?, blocks_json = ?::jsonb, seo_json = ?::jsonb,
                     updated_at = ? WHERE id = ?""")
          .params(body.title(), body.summary(), content, jsonb.write(body.seo()), ts(now()), latest.id()).update();
    } else {
      newDraft(id, latest.seq() + 1, body.title(), body.summary(), content, jsonb.write(body.seo()), actor.id());
    }
    if (body.slug() != null && !body.slug().equals(a.slug())) {
      jdbc.sql("UPDATE article SET slug = ? WHERE id = ?").params(body.slug(), id).update();
      if (a.firstPublishedAt() != null) {
        slugs.redirect(PUBLIC_PREFIX + a.slug(), PUBLIC_PREFIX + body.slug(), actor.id());
      }
    }
    jdbc.sql("UPDATE article SET type = ?, author_id = ? WHERE id = ?").params(body.type(), body.authorId(), id).update();
    // ponytail: slug, type, author and categories live on the article and go public at once (reviewer-only once
    // published, see guardLiveFields); move them onto the revision if they ever need review like the content.
    writeCategories(id, body);
    return bump(id, actor, "UPDATE", before);
  }

  // ---- workflow ----

  /** One workflow step. Returns {@link PublishResult} for publish, {@link ArticleDto} otherwise. */
  @Transactional
  public Object act(long id, Action action, ActionBody body, long expectedVersion, CurrentActor actor) {
    Locked a = lock(id, expectedVersion);
    if (action == Action.PUBLISH) {
      return publishLocked(a, requireRevision(body), actor);
    }
    ArticleDto before = find(id);
    if (ArticleWorkflow.movesArticle(action)) {
      String next = ArticleWorkflow.nextArticleState(action, a.state());
      if (action == Action.UNPUBLISH && (body.reason() == null || body.reason().isBlank())) {
        throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "REASON_REQUIRED", "Cần ghi lý do gỡ bài.");
      }
      jdbc.sql("UPDATE article SET state = ? WHERE id = ?").params(next, id).update();
      cancelSchedules(id);
      ArticleDto after = bump(id, actor, action.name(), before, body.reason());
      outbox.append(action == Action.UNPUBLISH ? "ARTICLE_UNPUBLISHED" : "ARTICLE_ARCHIVED", id, after.version(),
          Map.of("aggregateId", id, "version", after.version()));
      return after;
    }
    long revisionId = requireRevision(body);
    RevisionDto rev = revision(id, revisionId);
    if (action == Action.RESTORE) {
      newDraft(id, before.revision().seq() + 1, rev.title(), rev.summary(), rev.blocks().toString(),
          rev.seo().toString(), actor.id());
      return bump(id, actor, "RESTORE", before);
    }
    String next = ArticleWorkflow.nextRevisionState(action, rev.workflowState());
    switch (action) {
      case APPROVE -> approve(revisionId, body.checklist(), actor);
      case SCHEDULE -> {
        if (before.revision().id() != revisionId) {
          throw superseded();
        }
        schedule(a, revisionId, body.scheduledAt(), actor);
      }
      case CANCEL_SCHEDULE -> jdbc.sql("""
              UPDATE article_revision SET workflow_state = 'APPROVED', scheduled_at = NULL, scheduled_by = NULL
               WHERE id = ?""").param(revisionId).update();
      default -> jdbc.sql("UPDATE article_revision SET workflow_state = ?, updated_at = ? WHERE id = ?")
          .params(next, ts(now()), revisionId).update();
    }
    return bump(id, actor, action.name(), before, body.reason());
  }

  /** The publish transaction (spec §4.2.4). The controller and the scheduler both come through here. */
  @Transactional
  public PublishResult publish(long articleId, long revisionId, long expectedVersion, CurrentActor actor) {
    return publishLocked(lock(articleId, expectedVersion), revisionId, actor);
  }

  private PublishResult publishLocked(Locked a, long revisionId, CurrentActor actor) {
    if (a.state().equals("ARCHIVED")) {
      throw new DomainException(HttpStatus.CONFLICT, "ARTICLE_ARCHIVED", "Bài đã lưu trữ, không thể xuất bản lại.");
    }
    RevisionDto rev = revision(a.id(), revisionId);
    ArticleWorkflow.nextRevisionState(Action.PUBLISH, rev.workflowState());
    if (a.publishedRevisionId() != null && revisionId != a.publishedRevisionId()
        && (rev.workflowState().equals("PUBLISHED") || rev.seq() < revision(a.id(), a.publishedRevisionId()).seq())) {
      throw superseded(); // going back goes through restore: a new revision, reviewed again (spec §4.2.5)
    }
    boolean hasPrimary = jdbc.sql("SELECT EXISTS (SELECT 1 FROM content_category WHERE article_id = ? AND is_primary)")
        .param(a.id()).query(Boolean.class).single();
    if (!hasPrimary) {
      throw new DomainException(HttpStatus.CONFLICT, "ARTICLE_NO_PRIMARY_CATEGORY",
          "Bài cần một chủ đề chính trước khi xuất bản.");
    }
    List<Block> parsed = blocks.parse(rev.blocks()); // products may have changed since approval
    ArticleDto before = find(a.id());
    Instant now = now();
    jdbc.sql("""
            UPDATE article_revision SET workflow_state = 'PUBLISHED', scheduled_at = NULL, scheduled_by = NULL
             WHERE id = ?""").param(revisionId).update();
    writePlacements(a.id(), revisionId, parsed, rev.seo());
    jdbc.sql("""
            UPDATE article SET state = 'PUBLISHED', published_revision_id = ?, published_at = ?,
                   first_published_at = coalesce(first_published_at, ?) WHERE id = ?""")
        .params(revisionId, ts(now), ts(now), a.id()).update();
    ArticleDto after = bump(a.id(), actor, "PUBLISH", before);
    outbox.append("ARTICLE_PUBLISHED", a.id(), after.version(),
        Map.of("aggregateId", a.id(), "version", after.version()));
    return new PublishResult(a.id(), revisionId, after.version(), now, "PENDING");
  }

  private void approve(long revisionId, List<String> checklist, CurrentActor actor) {
    Set<String> ticked = checklist == null ? Set.of() : Set.copyOf(checklist);
    if (!ticked.containsAll(ArticleWorkflow.CHECKLIST)) {
      throw new DomainException(HttpStatus.CONFLICT, "REVIEW_CHECKLIST_INCOMPLETE",
          "Cần tick đủ các mục kiểm tra trước khi duyệt.");
    }
    Instant now = now();
    Map<String, Object> stored = new LinkedHashMap<>();
    stored.put("items", ArticleWorkflow.CHECKLIST);
    stored.put("reviewerId", actor.id());
    stored.put("reviewedAt", now.toString());
    jdbc.sql("""
            UPDATE article_revision SET workflow_state = 'APPROVED', reviewer_id = ?, reviewed_at = ?,
                   review_checklist = ?::jsonb, updated_at = ? WHERE id = ?""")
        .params(actor.id(), ts(now), jsonb.write(stored), ts(now), revisionId).update();
  }

  private void schedule(Locked a, long revisionId, OffsetDateTime at, CurrentActor actor) {
    if (a.state().equals("ARCHIVED")) {
      throw new DomainException(HttpStatus.CONFLICT, "ARTICLE_ARCHIVED", "Bài đã lưu trữ, không thể hẹn giờ.");
    }
    if (at == null || !at.toInstant().isAfter(now())) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "SCHEDULE_NOT_IN_FUTURE",
          "Thời điểm hẹn phải ở tương lai.");
    }
    cancelSchedules(a.id()); // one pending schedule per article
    jdbc.sql("""
            UPDATE article_revision SET workflow_state = 'SCHEDULED', scheduled_at = ?, scheduled_by = ?, updated_at = ?
             WHERE id = ?""").params(ts(at.toInstant()), actor.id(), ts(now()), revisionId).update();
  }

  // ---- reads ----

  public ArticleDto find(long id) {
    ArticleDto a = jdbc.sql("""
            SELECT a.id, a.slug, a.type, a.author_id, a.state, a.published_revision_id, a.first_published_at,
                   a.published_at, a.version,
                   (SELECT cc.category_id FROM content_category cc WHERE cc.article_id = a.id AND cc.is_primary) AS primary_id,
                   (SELECT coalesce(array_agg(cc.category_id ORDER BY cc.category_id), '{}')
                      FROM content_category cc WHERE cc.article_id = a.id) AS category_ids
              FROM article a WHERE a.id = ?""")
        .param(id).query((rs, row) -> new ArticleDto(rs.getLong("id"), rs.getString("slug"), rs.getString("type"),
            rs.getLong("author_id"), rs.getString("state"), rs.getObject("published_revision_id", Long.class),
            instant(rs, "first_published_at"), instant(rs, "published_at"), rs.getObject("primary_id", Long.class),
            longs(rs), rs.getLong("version"), null))
        .optional().orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy bài viết."));
    RevisionDto latest = jdbc.sql(REVISION + " WHERE article_id = ? ORDER BY seq DESC LIMIT 1").param(id)
        .query(this::mapRevision).single();
    return new ArticleDto(a.id(), a.slug(), a.type(), a.authorId(), a.state(), a.publishedRevisionId(),
        a.firstPublishedAt(), a.publishedAt(), a.primaryCategoryId(), a.categoryIds(), a.version(), latest);
  }

  public RevisionDto revision(long articleId, long revisionId) {
    return jdbc.sql(REVISION + " WHERE article_id = ? AND id = ?").params(articleId, revisionId)
        .query(this::mapRevision).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "REVISION_NOT_FOUND", "Không tìm thấy phiên bản."));
  }

  // ---- helpers ----

  private Locked lock(long id, long expectedVersion) {
    Locked a = jdbc.sql("""
            SELECT id, slug, state, version, first_published_at, published_revision_id FROM article
             WHERE id = ? FOR UPDATE""")
        .param(id).query((rs, row) -> new Locked(rs.getLong("id"), rs.getString("slug"), rs.getString("state"),
            rs.getLong("version"), instant(rs, "first_published_at"), rs.getObject("published_revision_id", Long.class)))
        .optional().orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy bài viết."));
    if (a.version() != expectedVersion) {
      throw ETags.versionConflict(find(id));
    }
    return a;
  }

  private ArticleDto bump(long id, CurrentActor actor, String action, ArticleDto before) {
    return bump(id, actor, action, before, null);
  }

  /** Bumps the ETag and audits; a reviewer's reason (reject, unpublish) is kept with the audit row. */
  private ArticleDto bump(long id, CurrentActor actor, String action, ArticleDto before, String reason) {
    jdbc.sql("UPDATE article SET version = version + 1, updated_at = ? WHERE id = ?").params(ts(now()), id).update();
    ArticleDto after = find(id);
    Object audited = after;
    if (reason != null && !reason.isBlank()) {
      Map<String, Object> withReason = new LinkedHashMap<>();
      withReason.put("article", after);
      withReason.put("reason", reason);
      audited = withReason;
    }
    audit.record(actor.id(), action, "ARTICLE", id, before, audited);
    return after;
  }

  /**
   * Slug, type, author and categories are read by the public site straight from the article row, so once an
   * article has been public only a reviewer changes them, and a live article always keeps its primary category.
   */
  private static void guardLiveFields(Locked a, ArticleDto before, ArticleWrite body, CurrentActor actor) {
    if (a.firstPublishedAt() == null) {
      return;
    }
    if (a.state().equals("PUBLISHED") && body.primaryCategoryId() == null) {
      throw new DomainException(HttpStatus.CONFLICT, "ARTICLE_NO_PRIMARY_CATEGORY",
          "Bài đang công khai phải giữ một chủ đề chính.");
    }
    Set<Long> categories = new LinkedHashSet<>(body.categoryIds() == null ? List.of() : body.categoryIds());
    if (body.primaryCategoryId() != null) {
      categories.add(body.primaryCategoryId());
    }
    boolean changed = (body.slug() != null && !body.slug().equals(a.slug())) || !body.type().equals(before.type())
        || body.authorId() != before.authorId() || !Objects.equals(body.primaryCategoryId(), before.primaryCategoryId())
        || !categories.equals(new LinkedHashSet<>(before.categoryIds()));
    if (changed && actor.role() == Role.EDITOR) {
      throw new DomainException(HttpStatus.FORBIDDEN, "REVIEWER_REQUIRED",
          "Bài đã xuất bản: chỉ người duyệt được đổi đường dẫn, loại bài, tác giả hoặc chủ đề.");
    }
  }

  private void checkOgImage(Seo seo) {
    if (seo != null && seo.ogImageMediaId() != null && !jdbc.sql(
            "SELECT EXISTS (SELECT 1 FROM media_asset WHERE id = ? AND status = 'READY')")
        .param(seo.ogImageMediaId()).query(Boolean.class).single()) {
      throw new DomainException("VALIDATION_FAILED", "Dữ liệu không hợp lệ.", List.of(new ApiError.FieldError(
          "seo.ogImageMediaId", "MEDIA_NOT_READY", "Ảnh chưa sẵn sàng hoặc không tồn tại.")));
    }
  }

  private static DomainException superseded() {
    return new DomainException(HttpStatus.CONFLICT, "REVISION_SUPERSEDED",
        "Đã có phiên bản mới hơn. Hãy khôi phục bản cũ thành bản nháp nếu muốn dùng lại.");
  }

  private void insertRevision(long articleId, int seq, String title, String summary, String blocksJson,
                              String seoJson, long actorId) {
    jdbc.sql("""
            INSERT INTO article_revision (article_id, seq, title, summary, blocks_json, seo_json, created_by)
            VALUES (?, ?, ?, ?, ?::jsonb, coalesce(?::jsonb, '{}'::jsonb), ?)""")
        .params(articleId, seq, title, summary, blocksJson, seoJson, actorId).update();
  }

  /** A new revision invalidates any pending schedule (spec §4.2.3). */
  private void newDraft(long articleId, int seq, String title, String summary, String blocksJson, String seoJson,
                        long actorId) {
    cancelSchedules(articleId);
    insertRevision(articleId, seq, title, summary, blocksJson, seoJson, actorId);
  }

  private void cancelSchedules(long articleId) {
    jdbc.sql("""
            UPDATE article_revision SET workflow_state = 'APPROVED', scheduled_at = NULL, scheduled_by = NULL
             WHERE article_id = ? AND workflow_state = 'SCHEDULED'""").param(articleId).update();
  }

  /** CTA rows for the live revision, and its images marked in use so they cannot be deleted from under it. */
  private void writePlacements(long articleId, long revisionId, List<Block> parsed, JsonNode seo) {
    jdbc.sql("DELETE FROM placement WHERE revision_id = ?").param(revisionId).update();
    jdbc.sql("DELETE FROM media_usage WHERE target_type = 'ARTICLE' AND target_id = ?").param(articleId).update();
    if (seo != null && seo.hasNonNull("ogImageMediaId")) {
      jdbc.sql("""
              INSERT INTO media_usage (media_id, target_type, target_id) VALUES (?, 'ARTICLE', ?)
              ON CONFLICT DO NOTHING""").params(seo.get("ogImageMediaId").asLong(), articleId).update();
    }
    for (Block b : parsed) {
      if (b instanceof Block.Image img) {
        jdbc.sql("""
                INSERT INTO media_usage (media_id, target_type, target_id, alt) VALUES (?, 'ARTICLE', ?, ?)
                ON CONFLICT DO NOTHING""").params(img.mediaId(), articleId, img.alt()).update();
      }
      if (b instanceof Block.ProductRef r) {
        jdbc.sql("""
                INSERT INTO placement (revision_id, article_id, block_id, position, product_id, variant_id, campaign_id)
                SELECT ?, ?, ?, 0, ?, ?, id FROM campaign WHERE code = 'DEFAULT'""")
            .params(revisionId, articleId, r.blockId(), r.productId(), r.variantId()).update();
      }
    }
  }

  private void writeCategories(long id, ArticleWrite body) {
    Set<Long> ids = new LinkedHashSet<>(body.categoryIds() == null ? List.of() : body.categoryIds());
    if (body.primaryCategoryId() != null) {
      ids.add(body.primaryCategoryId());
    }
    jdbc.sql("DELETE FROM content_category WHERE article_id = ?").param(id).update();
    for (Long categoryId : ids) {
      jdbc.sql("INSERT INTO content_category (article_id, category_id, is_primary) VALUES (?, ?, ?)")
          .params(id, categoryId, categoryId.equals(body.primaryCategoryId())).update();
    }
  }

  /** Validated blocks re-serialized in canonical form: what is stored is exactly what was checked. */
  private String canonicalBlocks(JsonNode raw) {
    try {
      return json.writerFor(BLOCK_LIST).writeValueAsString(blocks.parse(raw));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  private static long requireRevision(ActionBody body) {
    if (body.revisionId() == null) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "REVISION_REQUIRED", "Thiếu phiên bản (revisionId).");
    }
    return body.revisionId();
  }

  private static final String REVISION = """
      SELECT id, seq, workflow_state, title, summary, blocks_json::text AS blocks, seo_json::text AS seo, scheduled_at,
             review_checklist::text AS checklist, reviewer_id, reviewed_at, updated_at
        FROM article_revision""";

  private RevisionDto mapRevision(ResultSet rs, int row) throws SQLException {
    return new RevisionDto(rs.getLong("id"), rs.getInt("seq"), rs.getString("workflow_state"), rs.getString("title"),
        rs.getString("summary"), jsonb.read(rs.getString("blocks")), jsonb.read(rs.getString("seo")),
        instant(rs, "scheduled_at"), jsonb.read(rs.getString("checklist")), rs.getObject("reviewer_id", Long.class),
        instant(rs, "reviewed_at"), instant(rs, "updated_at"));
  }

  private static List<Long> longs(ResultSet rs) throws SQLException {
    List<Long> out = new ArrayList<>();
    for (Object o : (Object[]) rs.getArray("category_ids").getArray()) {
      out.add(((Number) o).longValue());
    }
    return out;
  }

  static Instant instant(ResultSet rs, String column) throws SQLException {
    Timestamp t = rs.getTimestamp(column);
    return t == null ? null : t.toInstant();
  }

  private Instant now() {
    return clock.instant();
  }

  private static Timestamp ts(Instant i) {
    return i == null ? null : Timestamp.from(i);
  }
}

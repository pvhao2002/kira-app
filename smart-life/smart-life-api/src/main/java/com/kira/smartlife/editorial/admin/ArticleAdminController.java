package com.kira.smartlife.editorial.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.common.IdempotencyService;
import com.kira.smartlife.common.PageDto;
import com.kira.smartlife.editorial.ArticleService;
import com.kira.smartlife.editorial.ArticleService.ActionBody;
import com.kira.smartlife.editorial.ArticleService.ArticleDto;
import com.kira.smartlife.editorial.ArticleService.ArticleWrite;
import com.kira.smartlife.editorial.ArticleService.PublishResult;
import com.kira.smartlife.editorial.ArticleWorkflow.Action;
import com.kira.smartlife.identity.CurrentActor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.security.core.annotation.AuthenticationPrincipal;

/**
 * Articles. EDITOR+ writes content and submits; every other workflow action is REVIEWER+ (enforced by URL in
 * SecurityConfig, before the body is read). Actions need If-Match and an Idempotency-Key.
 */
@RestController
@RequestMapping("/api/v1/admin/articles")
public class ArticleAdminController {

  public record ArticleListItem(long id, String slug, String state, String title, String workflowState,
                                Instant updatedAt, long version) {}

  private final ArticleService articles;
  private final IdempotencyService idempotency;
  private final ObjectMapper json;
  private final JdbcClient jdbc;

  public ArticleAdminController(ArticleService articles, IdempotencyService idempotency, ObjectMapper json,
                                JdbcClient jdbc) {
    this.articles = articles;
    this.idempotency = idempotency;
    this.json = json;
    this.jdbc = jdbc;
  }

  @GetMapping
  PageDto<ArticleListItem> list(@RequestParam(required = false) @Size(max = 200) String q,
                                @RequestParam(required = false) String state,
                                @RequestParam(defaultValue = "0") @Min(0) int page,
                                @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    String like = q == null ? null : "%" + q.strip().toLowerCase() + "%";
    List<ArticleListItem> items = jdbc.sql("""
            SELECT a.id, a.slug, a.state, r.title, r.workflow_state, a.updated_at, a.version
              FROM article a
              JOIN LATERAL (SELECT title, workflow_state FROM article_revision
                             WHERE article_id = a.id ORDER BY seq DESC LIMIT 1) r ON true
             WHERE (CAST(:q AS text) IS NULL OR lower(r.title) LIKE :q OR a.slug LIKE :q)
               AND (CAST(:state AS text) IS NULL OR a.state = :state)
             ORDER BY a.updated_at DESC, a.id DESC LIMIT :size OFFSET :offset""")
        .param("q", like).param("state", state).param("size", size).param("offset", (long) page * size)
        .query((rs, row) -> new ArticleListItem(rs.getLong("id"), rs.getString("slug"), rs.getString("state"),
            rs.getString("title"), rs.getString("workflow_state"), rs.getTimestamp("updated_at").toInstant(),
            rs.getLong("version")))
        .list();
    return new PageDto<>(items, page, size);
  }

  @GetMapping("/{id}")
  ResponseEntity<ArticleDto> get(@PathVariable long id) {
    return ok(articles.find(id));
  }

  @PostMapping
  ResponseEntity<ArticleDto> create(@Valid @RequestBody ArticleWrite body, @AuthenticationPrincipal CurrentActor actor) {
    ArticleDto a = articles.create(body, actor);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(a.version())).body(a);
  }

  @PatchMapping("/{id}")
  ResponseEntity<ArticleDto> update(@PathVariable long id, @Valid @RequestBody ArticleWrite body,
                                    @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    return ok(articles.update(id, ETags.requireIfMatch(req), body, actor));
  }

  @PostMapping("/{id}/{action}")
  ResponseEntity<?> act(@PathVariable long id, @PathVariable String action, @Valid @RequestBody ActionBody body,
                        @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) throws Exception {
    Action a = Action.fromPath(action);
    if (a == null || !action.equals(action.toLowerCase())) {
      throw new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không có thao tác này.");
    }
    String key = IdempotencyService.requireKey(req);
    long expected = ETags.requireIfMatch(req);
    @SuppressWarnings("unchecked")
    Class<Object> type = (Class<Object>) (Class<?>) (a == Action.PUBLISH ? PublishResult.class : ArticleDto.class);
    Object result = idempotency.run(key, actor.id(), "POST /api/v1/admin/articles/" + id + "/" + action,
        json.writeValueAsBytes(body), type, () -> articles.act(id, a, body, expected, actor));
    if (result instanceof PublishResult p) {
      return ResponseEntity.ok().eTag(ETags.of(p.version())).body(p);
    }
    ArticleDto dto = (ArticleDto) result;
    HttpStatus status = a == Action.SCHEDULE ? HttpStatus.ACCEPTED : HttpStatus.OK;
    return ResponseEntity.status(status).eTag(ETags.of(dto.version())).body(dto);
  }

  private static ResponseEntity<ArticleDto> ok(ArticleDto a) {
    return ResponseEntity.ok().eTag(ETags.of(a.version())).body(a);
  }
}

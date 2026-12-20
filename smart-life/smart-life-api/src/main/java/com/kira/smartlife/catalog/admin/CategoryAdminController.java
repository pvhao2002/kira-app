package com.kira.smartlife.catalog.admin;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Category tree, at most three levels deep and never cyclic (spec §7.2). */
@RestController
@RequestMapping("/api/v1/admin/categories")
@PreAuthorize("hasRole('EDITOR')")
public class CategoryAdminController {

  static final int MAX_DEPTH = 3;

  public record CategoryDto(long id, Long parentId, String slug, String name, String intro, int sortOrder,
                            boolean enabled, long version) {}

  public record CategoryWrite(Long parentId, @NotBlank @Size(max = 120) @Pattern(regexp = ProductAdminController.SLUG) String slug,
                              @NotBlank @Size(max = 120) String name, @Size(max = 2000) String intro,
                              Integer sortOrder) {}

  private final JdbcClient jdbc;
  private final AuditLog audit;
  private final OutboxWriter outbox;

  public CategoryAdminController(JdbcClient jdbc, AuditLog audit, OutboxWriter outbox) {
    this.jdbc = jdbc;
    this.audit = audit;
    this.outbox = outbox;
  }

  @GetMapping
  List<CategoryDto> list() {
    return jdbc.sql(SELECT + " ORDER BY parent_id NULLS FIRST, sort_order, id").query(CategoryDto.class).list();
  }

  @GetMapping("/{id}")
  ResponseEntity<CategoryDto> get(@PathVariable long id) {
    return ok(find(id));
  }

  @PostMapping
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CategoryDto> create(@Valid @RequestBody CategoryWrite body, @AuthenticationPrincipal CurrentActor actor) {
    lockTree();
    checkPlacement(null, body.parentId());
    long id = jdbc.sql("""
            INSERT INTO category (parent_id, slug, name, intro, sort_order) VALUES (?, ?, ?, ?, ?) RETURNING id""")
        .params(body.parentId(), body.slug(), body.name(), body.intro(), sortOrder(body))
        .query(Long.class).single();
    CategoryDto after = find(id);
    emit(actor, "CREATE", null, after);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  @PatchMapping("/{id}")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CategoryDto> update(@PathVariable long id, @Valid @RequestBody CategoryWrite body,
                                     @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    lockTree();
    CategoryDto before = find(id);
    checkPlacement(id, body.parentId());
    int rows = jdbc.sql("""
            UPDATE category SET parent_id = ?, slug = ?, name = ?, intro = ?, sort_order = ?, version = version + 1,
                   updated_at = now()
             WHERE id = ? AND version = ?""")
        .params(body.parentId(), body.slug(), body.name(), body.intro(), sortOrder(body), id, expected).update();
    return changed(rows, actor, "UPDATE", before);
  }

  @PostMapping("/{id}/activate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CategoryDto> activate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                       HttpServletRequest req) {
    return setEnabled(id, true, actor, req);
  }

  @PostMapping("/{id}/deactivate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CategoryDto> deactivate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                         HttpServletRequest req) {
    return setEnabled(id, false, actor, req);
  }

  private ResponseEntity<CategoryDto> setEnabled(long id, boolean enabled, CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    CategoryDto before = find(id);
    int rows = jdbc.sql("""
            UPDATE category SET enabled = ?, version = version + 1, updated_at = now() WHERE id = ? AND version = ?""")
        .params(enabled, id, expected).update();
    return changed(rows, actor, enabled ? "ACTIVATE" : "DEACTIVATE", before);
  }

  /**
   * Tree checks read other rows, so two concurrent moves could each pass and together form a cycle. One transaction
   * lock serializes tree writes; categories change rarely.
   */
  private void lockTree() {
    jdbc.sql("SELECT pg_advisory_xact_lock(hashtext('smart-life.category-tree'))").query().singleValue();
  }

  /** The new parent's depth plus the moved subtree's height must stay within {@link #MAX_DEPTH}. */
  private void checkPlacement(Long id, Long parentId) {
    if (parentId == null) {
      return;
    }
    find(parentId);
    // Ancestors of the new parent, including itself, with their depth from it (1 = the parent).
    List<Long> chain = jdbc.sql("""
            WITH RECURSIVE up(id, parent_id, n) AS (
              SELECT id, parent_id, 1 FROM category WHERE id = ?
              UNION ALL SELECT c.id, c.parent_id, up.n + 1 FROM category c JOIN up ON c.id = up.parent_id WHERE up.n < 10)
            SELECT id FROM up""").param(parentId).query(Long.class).list();
    if (id != null && chain.contains(id)) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "CATEGORY_CYCLE",
          "Không thể đặt danh mục vào bên trong chính nó.");
    }
    int height = id == null ? 1 : jdbc.sql("""
            WITH RECURSIVE down(id, n) AS (
              SELECT id, 1 FROM category WHERE id = ?
              UNION ALL SELECT c.id, down.n + 1 FROM category c JOIN down ON c.parent_id = down.id WHERE down.n < 10)
            SELECT max(n) FROM down""").param(id).query(Integer.class).single();
    if (chain.size() + height > MAX_DEPTH) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "CATEGORY_TOO_DEEP",
          "Danh mục chỉ được sâu tối đa " + MAX_DEPTH + " cấp.");
    }
  }

  private ResponseEntity<CategoryDto> changed(int rows, CurrentActor actor, String action, CategoryDto before) {
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    CategoryDto after = find(before.id());
    emit(actor, action, before, after);
    return ok(after);
  }

  private void emit(CurrentActor actor, String action, CategoryDto before, CategoryDto after) {
    audit.record(actor.id(), action, "CATEGORY", after.id(), before, after);
    // Category pages list products, so a category change revalidates like a product change.
    outbox.append("CATEGORY_CHANGED", after.id(), after.version(),
        Map.of("aggregateId", after.id(), "version", after.version()));
  }

  private static final String SELECT =
      "SELECT id, parent_id, slug, name, intro, sort_order, enabled, version FROM category";

  private CategoryDto find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(CategoryDto.class).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy danh mục."));
  }

  private static int sortOrder(CategoryWrite body) {
    return body.sortOrder() == null ? 0 : body.sortOrder();
  }

  private static ResponseEntity<CategoryDto> ok(CategoryDto dto) {
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }
}

package com.kira.smartlife.catalog.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.common.Jsonb;
import com.kira.smartlife.common.PageDto;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Products. EDITOR+ reads, REVIEWER+ writes (P0, spec §2.1). PATCH replaces every writable field. */
@RestController
@RequestMapping("/api/v1/admin/products")
@PreAuthorize("hasRole('EDITOR')")
public class ProductAdminController {

  public static final String SLUG = "^[a-z0-9]+(-[a-z0-9]+)*$";

  public record ProductDto(long id, String slug, String name, String brand, String modelCode, String description,
                           String limitations, JsonNode attributes, String visibility, Instant verifiedAt,
                           Long primaryCategoryId, List<Long> categoryIds, long version) {}

  public record ProductWrite(@NotBlank @Size(max = 120) @Pattern(regexp = SLUG) String slug,
                             @NotBlank @Size(max = 200) String name, @Size(max = 100) String brand,
                             @Size(max = 60) String modelCode, String description, String limitations,
                             JsonNode attributes, Instant verifiedAt, Long primaryCategoryId, List<Long> categoryIds) {}

  private final JdbcClient jdbc;
  private final Jsonb jsonb;
  private final AuditLog audit;
  private final OutboxWriter outbox;

  public ProductAdminController(JdbcClient jdbc, Jsonb jsonb, AuditLog audit, OutboxWriter outbox) {
    this.jdbc = jdbc;
    this.jsonb = jsonb;
    this.audit = audit;
    this.outbox = outbox;
  }

  @GetMapping
  PageDto<ProductDto> list(@RequestParam(required = false) @Size(max = 200) String q,
                           @RequestParam(defaultValue = "0") @Min(0) int page,
                           @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    String like = q == null ? null : "%" + q.strip().toLowerCase() + "%";
    List<ProductDto> items = jdbc.sql(SELECT + """
             WHERE (CAST(:q AS text) IS NULL OR lower(p.name) LIKE :q OR lower(p.slug) LIKE :q
                    OR lower(p.model_code) LIKE :q)
             ORDER BY p.id DESC LIMIT :size OFFSET :offset""")
        .params(Map.of("size", size, "offset", (long) page * size)).param("q", like)
        .query(this::map).list();
    return new PageDto<>(items, page, size);
  }

  @GetMapping("/{id}")
  ResponseEntity<ProductDto> get(@PathVariable long id) {
    return ok(find(id));
  }

  @PostMapping
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<ProductDto> create(@Valid @RequestBody ProductWrite body, @AuthenticationPrincipal CurrentActor actor) {
    long id = jdbc.sql("""
            INSERT INTO product (slug, name, brand, model_code, description, limitations, attributes, verified_at)
            VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?) RETURNING id""")
        .params(body.slug(), body.name(), body.brand(), body.modelCode(), body.description(), body.limitations(),
            jsonb.write(body.attributes()), ts(body.verifiedAt()))
        .query(Long.class).single();
    writeCategories(id, body);
    ProductDto after = find(id);
    audit.record(actor.id(), "CREATE", "PRODUCT", id, null, after);
    outbox.append("PRODUCT_CHANGED", id, after.version(), Map.of("aggregateId", id, "version", after.version()));
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  @PatchMapping("/{id}")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<ProductDto> update(@PathVariable long id, @Valid @RequestBody ProductWrite body,
                                    @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    ProductDto before = find(id);
    int rows = jdbc.sql("""
            UPDATE product SET slug = ?, name = ?, brand = ?, model_code = ?, description = ?, limitations = ?,
                   attributes = ?::jsonb, verified_at = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ?""")
        .params(body.slug(), body.name(), body.brand(), body.modelCode(), body.description(), body.limitations(),
            jsonb.write(body.attributes()), ts(body.verifiedAt()), id, expected)
        .update();
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    writeCategories(id, body);
    return changed(actor, "UPDATE", before);
  }

  @PostMapping("/{id}/activate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<ProductDto> activate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                      HttpServletRequest req) {
    ProductDto before = find(id);
    boolean hasVariant = jdbc.sql("SELECT EXISTS (SELECT 1 FROM variant WHERE product_id = ? AND enabled)")
        .param(id).query(Boolean.class).single();
    if (before.primaryCategoryId() == null || !hasVariant) {
      throw new DomainException(HttpStatus.CONFLICT, "PRODUCT_INCOMPLETE",
          "Sản phẩm cần một danh mục chính và ít nhất một biến thể đang bật trước khi công khai.");
    }
    return setVisibility(id, "PUBLIC", actor, req, before);
  }

  @PostMapping("/{id}/deactivate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<ProductDto> deactivate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                        HttpServletRequest req) {
    return setVisibility(id, "HIDDEN", actor, req, find(id));
  }

  private ResponseEntity<ProductDto> setVisibility(long id, String visibility, CurrentActor actor,
                                                   HttpServletRequest req, ProductDto before) {
    long expected = ETags.requireIfMatch(req);
    int rows = jdbc.sql("""
            UPDATE product SET visibility = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ?""").params(visibility, id, expected).update();
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    return changed(actor, visibility.equals("PUBLIC") ? "ACTIVATE" : "DEACTIVATE", before);
  }

  private ResponseEntity<ProductDto> changed(CurrentActor actor, String action, ProductDto before) {
    ProductDto after = find(before.id());
    audit.record(actor.id(), action, "PRODUCT", after.id(), before, after);
    outbox.append("PRODUCT_CHANGED", after.id(), after.version(),
        Map.of("aggregateId", after.id(), "version", after.version()));
    return ok(after);
  }

  /** Replaces the product's categories; the primary one is always among them (spec §7.2). */
  private void writeCategories(long id, ProductWrite body) {
    Set<Long> ids = new LinkedHashSet<>(body.categoryIds() == null ? List.of() : body.categoryIds());
    if (body.primaryCategoryId() != null) {
      ids.add(body.primaryCategoryId());
    }
    jdbc.sql("DELETE FROM product_category WHERE product_id = ?").param(id).update();
    for (Long categoryId : ids) {
      jdbc.sql("INSERT INTO product_category (product_id, category_id, is_primary) VALUES (?, ?, ?)")
          .params(id, categoryId, categoryId.equals(body.primaryCategoryId())).update();
    }
  }

  private static final String SELECT = """
      SELECT p.id, p.slug, p.name, p.brand, p.model_code, p.description, p.limitations, p.attributes::text AS attributes,
             p.visibility, p.verified_at, p.version,
             (SELECT pc.category_id FROM product_category pc WHERE pc.product_id = p.id AND pc.is_primary) AS primary_id,
             (SELECT coalesce(array_agg(pc.category_id ORDER BY pc.category_id), '{}')
                FROM product_category pc WHERE pc.product_id = p.id) AS category_ids
        FROM product p
      """;

  private ProductDto find(long id) {
    return jdbc.sql(SELECT + " WHERE p.id = :id").param("id", id).query(this::map).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy sản phẩm."));
  }

  private ProductDto map(ResultSet rs, int row) throws SQLException {
    List<Long> categories = new ArrayList<>();
    for (Object o : (Object[]) rs.getArray("category_ids").getArray()) {
      categories.add(((Number) o).longValue());
    }
    Timestamp verified = rs.getTimestamp("verified_at");
    return new ProductDto(rs.getLong("id"), rs.getString("slug"), rs.getString("name"), rs.getString("brand"),
        rs.getString("model_code"), rs.getString("description"), rs.getString("limitations"),
        jsonb.read(rs.getString("attributes")), rs.getString("visibility"),
        verified == null ? null : verified.toInstant(), rs.getObject("primary_id", Long.class), categories,
        rs.getLong("version"));
  }

  private static ResponseEntity<ProductDto> ok(ProductDto dto) {
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }

  private static Timestamp ts(Instant i) {
    return i == null ? null : Timestamp.from(i);
  }
}

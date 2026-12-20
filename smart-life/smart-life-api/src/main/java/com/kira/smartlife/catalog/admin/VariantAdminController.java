package com.kira.smartlife.catalog.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.Dates;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.common.Jsonb;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Variants and their editorial price band (spec §5.2.3). A band is never a price, only a range a reviewer verified. */
@RestController
@RequestMapping("/api/v1/admin/variants")
@PreAuthorize("hasRole('EDITOR')")
public class VariantAdminController {

  public record PriceBand(@NotNull @PositiveOrZero @Digits(integer = 12, fraction = 0) BigDecimal minVnd,
                          @NotNull @PositiveOrZero @Digits(integer = 12, fraction = 0) BigDecimal maxVnd,
                          Instant verifiedAt) {
    @AssertTrue(message = "Giá thấp nhất phải nhỏ hơn hoặc bằng giá cao nhất.")
    public boolean isOrdered() {
      return minVnd == null || maxVnd == null || minVnd.compareTo(maxVnd) <= 0;
    }
  }

  public record VariantDto(long id, long productId, String code, String label, JsonNode spec, boolean isDefault,
                           boolean enabled, PriceBand priceBand, long version) {}

  public record VariantWrite(@NotNull Long productId,
                             @NotBlank @Size(max = 60) @Pattern(regexp = ProductAdminController.SLUG) String code,
                             @Size(max = 120) String label, JsonNode spec, boolean isDefault,
                             @Valid PriceBand priceBand) {}

  private final JdbcClient jdbc;
  private final Jsonb jsonb;
  private final AuditLog audit;
  private final OutboxWriter outbox;
  private final Clock clock;

  public VariantAdminController(JdbcClient jdbc, Jsonb jsonb, AuditLog audit, OutboxWriter outbox, Clock clock) {
    this.jdbc = jdbc;
    this.jsonb = jsonb;
    this.audit = audit;
    this.outbox = outbox;
    this.clock = clock;
  }

  @GetMapping
  List<VariantDto> list(@RequestParam long productId) {
    return jdbc.sql(SELECT + " WHERE product_id = ? ORDER BY is_default DESC, id").param(productId)
        .query(this::map).list();
  }

  @GetMapping("/{id}")
  ResponseEntity<VariantDto> get(@PathVariable long id) {
    return ok(find(id));
  }

  @PostMapping
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<VariantDto> create(@Valid @RequestBody VariantWrite body, @AuthenticationPrincipal CurrentActor actor) {
    PriceBand band = stamp(body.priceBand());
    long id = jdbc.sql("""
            INSERT INTO variant (product_id, code, label, spec_json, is_default, price_band_min_vnd, price_band_max_vnd,
                                 price_band_verified_at)
            VALUES (?, ?, ?, ?::jsonb, ?, ?, ?, ?) RETURNING id""")
        .params(body.productId(), body.code(), body.label(), jsonb.write(body.spec()), body.isDefault(),
            band == null ? null : band.minVnd(), band == null ? null : band.maxVnd(), verifiedAt(band))
        .query(Long.class).single();
    VariantDto after = find(id);
    emit(actor, "CREATE", null, after);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  /** Full replacement. A variant never moves to another product: offers point at (variant, product). */
  @PatchMapping("/{id}")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<VariantDto> update(@PathVariable long id, @Valid @RequestBody VariantWrite body,
                                    @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    VariantDto before = find(id);
    if (before.productId() != body.productId()) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "VARIANT_PRODUCT_IMMUTABLE",
          "Không thể chuyển biến thể sang sản phẩm khác.");
    }
    PriceBand band = stamp(body.priceBand());
    int rows = jdbc.sql("""
            UPDATE variant SET code = ?, label = ?, spec_json = ?::jsonb, is_default = ?, price_band_min_vnd = ?,
                   price_band_max_vnd = ?, price_band_verified_at = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ?""")
        .params(body.code(), body.label(), jsonb.write(body.spec()), body.isDefault(),
            band == null ? null : band.minVnd(), band == null ? null : band.maxVnd(), verifiedAt(band), id, expected)
        .update();
    return changed(rows, actor, "UPDATE", before);
  }

  @PostMapping("/{id}/activate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<VariantDto> activate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                      HttpServletRequest req) {
    return setEnabled(id, true, actor, req);
  }

  @PostMapping("/{id}/deactivate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<VariantDto> deactivate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                        HttpServletRequest req) {
    return setEnabled(id, false, actor, req);
  }

  private ResponseEntity<VariantDto> setEnabled(long id, boolean enabled, CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    VariantDto before = find(id);
    int rows = jdbc.sql("""
            UPDATE variant SET enabled = ?, version = version + 1, updated_at = now() WHERE id = ? AND version = ?""")
        .params(enabled, id, expected).update();
    return changed(rows, actor, enabled ? "ACTIVATE" : "DEACTIVATE", before);
  }

  /** A band sent without {@code verifiedAt} was verified now (plan Task 2.3). */
  private PriceBand stamp(PriceBand band) {
    if (band == null || band.verifiedAt() != null) {
      Dates.requireNotFuture(band == null ? null : band.verifiedAt(), clock);
      return band;
    }
    return new PriceBand(band.minVnd(), band.maxVnd(), clock.instant());
  }

  private static Timestamp verifiedAt(PriceBand band) {
    return band == null ? null : Timestamp.from(band.verifiedAt());
  }

  private ResponseEntity<VariantDto> changed(int rows, CurrentActor actor, String action, VariantDto before) {
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    VariantDto after = find(before.id());
    emit(actor, action, before, after);
    return ok(after);
  }

  /** Public pages show products, so a variant change is a change of its product. */
  private void emit(CurrentActor actor, String action, VariantDto before, VariantDto after) {
    audit.record(actor.id(), action, "VARIANT", after.id(), before, after);
    long productVersion = jdbc.sql("SELECT version FROM product WHERE id = ?").param(after.productId())
        .query(Long.class).single();
    outbox.append("PRODUCT_CHANGED", after.productId(), productVersion,
        Map.of("aggregateId", after.productId(), "version", productVersion));
  }

  private static final String SELECT = """
      SELECT id, product_id, code, label, spec_json::text AS spec, is_default, enabled, price_band_min_vnd,
             price_band_max_vnd, price_band_verified_at, version
        FROM variant""";

  private VariantDto find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(this::map).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy biến thể."));
  }

  private VariantDto map(ResultSet rs, int row) throws SQLException {
    Timestamp verified = rs.getTimestamp("price_band_verified_at");
    PriceBand band = verified == null ? null
        : new PriceBand(rs.getBigDecimal("price_band_min_vnd"), rs.getBigDecimal("price_band_max_vnd"),
            verified.toInstant());
    return new VariantDto(rs.getLong("id"), rs.getLong("product_id"), rs.getString("code"), rs.getString("label"),
        jsonb.read(rs.getString("spec")), rs.getBoolean("is_default"), rs.getBoolean("enabled"), band,
        rs.getLong("version"));
  }

  private static ResponseEntity<VariantDto> ok(VariantDto dto) {
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }
}

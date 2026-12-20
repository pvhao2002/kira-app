package com.kira.smartlife.catalog.admin;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.Dates;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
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

/** Offers entered by hand (source MANUAL). Status changes only through activate/deactivate. */
@RestController
@RequestMapping("/api/v1/admin/offers")
@PreAuthorize("hasRole('EDITOR')")
public class OfferAdminController {

  public record OfferDto(long id, long variantId, long productId, long shopId, String source, String externalRef,
                         String shopOfferRef, BigDecimal priceVnd, String stock, String priceBasis, Instant checkedAt,
                         Instant validUntil, String status, long version) {}

  public record OfferWrite(@NotNull Long variantId, @NotNull Long shopId, @NotBlank @Size(max = 120) String externalRef,
                           @Size(max = 120) String shopOfferRef,
                           @PositiveOrZero @Digits(integer = 12, fraction = 0) BigDecimal priceVnd,
                           @NotNull @Pattern(regexp = "IN_STOCK|OUT_OF_STOCK|UNKNOWN") String stock,
                           @NotNull @Pattern(regexp = "STANDARD|VOUCHER|MEMBER|BUNDLE") String priceBasis,
                           Instant checkedAt, Instant validUntil) {}

  static final String SOURCE = "MANUAL";

  private final JdbcClient jdbc;
  private final AuditLog audit;
  private final OutboxWriter outbox;
  private final Clock clock;

  public OfferAdminController(JdbcClient jdbc, AuditLog audit, OutboxWriter outbox, Clock clock) {
    this.clock = clock;
    this.jdbc = jdbc;
    this.audit = audit;
    this.outbox = outbox;
  }

  @GetMapping
  List<OfferDto> list(@RequestParam long variantId) {
    return jdbc.sql(SELECT + " WHERE variant_id = ? ORDER BY id").param(variantId).query(OfferDto.class).list();
  }

  @GetMapping("/{id}")
  ResponseEntity<OfferDto> get(@PathVariable long id) {
    return ok(find(id));
  }

  @PostMapping
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<OfferDto> create(@Valid @RequestBody OfferWrite body, @AuthenticationPrincipal CurrentActor actor) {
    Dates.requireNotFuture(body.checkedAt(), clock);
    long id = jdbc.sql("""
            INSERT INTO offer (variant_id, product_id, shop_id, source, external_ref, shop_offer_ref, price_vnd, stock,
                               price_basis, checked_at, valid_until)
            SELECT v.id, v.product_id, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM variant v WHERE v.id = ?
            RETURNING id""")
        .params(body.shopId(), SOURCE, body.externalRef(), body.shopOfferRef(), body.priceVnd(), body.stock(),
            body.priceBasis(), ts(body.checkedAt()), ts(body.validUntil()), body.variantId())
        .query(Long.class).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "VARIANT_NOT_FOUND",
            "Biến thể không tồn tại."));
    OfferDto after = find(id);
    emit(actor, "CREATE", null, after);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  /** Full replacement of the price facts; the offer stays on its variant. */
  @PatchMapping("/{id}")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<OfferDto> update(@PathVariable long id, @Valid @RequestBody OfferWrite body,
                                  @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    Dates.requireNotFuture(body.checkedAt(), clock);
    long expected = ETags.requireIfMatch(req);
    OfferDto before = find(id);
    if (before.variantId() != body.variantId()) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "OFFER_VARIANT_IMMUTABLE",
          "Không thể chuyển ưu đãi sang biến thể khác. Hãy tạo ưu đãi mới.");
    }
    int rows = jdbc.sql("""
            UPDATE offer SET shop_id = ?, external_ref = ?, shop_offer_ref = ?, price_vnd = ?, stock = ?,
                   price_basis = ?, checked_at = ?, valid_until = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ?""")
        .params(body.shopId(), body.externalRef(), body.shopOfferRef(), body.priceVnd(), body.stock(),
            body.priceBasis(), ts(body.checkedAt()), ts(body.validUntil()), id, expected)
        .update();
    return changed(rows, actor, "UPDATE", before);
  }

  @PostMapping("/{id}/activate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<OfferDto> activate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                    HttpServletRequest req) {
    return setStatus(id, "ACTIVE", actor, req);
  }

  @PostMapping("/{id}/deactivate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<OfferDto> deactivate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                      HttpServletRequest req) {
    return setStatus(id, "INACTIVE", actor, req);
  }

  private ResponseEntity<OfferDto> setStatus(long id, String status, CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    OfferDto before = find(id);
    int rows = jdbc.sql("""
            UPDATE offer SET status = ?, version = version + 1, updated_at = now() WHERE id = ? AND version = ?""")
        .params(status, id, expected).update();
    return changed(rows, actor, status.equals("ACTIVE") ? "ACTIVATE" : "DEACTIVATE", before);
  }

  private ResponseEntity<OfferDto> changed(int rows, CurrentActor actor, String action, OfferDto before) {
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    OfferDto after = find(before.id());
    emit(actor, action, before, after);
    return ok(after);
  }

  private void emit(CurrentActor actor, String action, OfferDto before, OfferDto after) {
    audit.record(actor.id(), action, "OFFER", after.id(), before, after);
    outbox.append("OFFER_CHANGED", after.id(), after.version(),
        Map.of("aggregateId", after.id(), "version", after.version()));
  }

  private static final String SELECT = """
      SELECT id, variant_id, product_id, shop_id, source, external_ref, shop_offer_ref, price_vnd, stock, price_basis,
             checked_at, valid_until, status, version
        FROM offer""";

  private OfferDto find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(OfferDto.class).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy ưu đãi."));
  }

  private static Timestamp ts(Instant i) {
    return i == null ? null : Timestamp.from(i);
  }

  private static ResponseEntity<OfferDto> ok(OfferDto dto) {
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }
}

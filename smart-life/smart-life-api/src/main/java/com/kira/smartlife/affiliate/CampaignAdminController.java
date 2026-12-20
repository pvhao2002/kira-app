package com.kira.smartlife.affiliate;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.sql.Timestamp;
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
import org.springframework.web.bind.annotation.RestController;

/** Campaigns group affiliate links in time; a link is live only while its campaign is enabled and running. */
@RestController
@RequestMapping("/api/v1/admin/campaigns")
@PreAuthorize("hasRole('EDITOR')")
public class CampaignAdminController {

  static final String DEFAULT = "DEFAULT";

  public record CampaignDto(long id, String code, String provider, String externalRef, Instant startsAt,
                            Instant endsAt, boolean enabled, long version) {}

  public record CampaignWrite(@NotBlank @Size(max = 60) @Pattern(regexp = "^[A-Z0-9_-]+$") String code,
                              @NotBlank @Size(max = 40) String provider, @Size(max = 120) String externalRef,
                              @NotNull Instant startsAt, Instant endsAt) {
    @AssertTrue(message = "Thời điểm kết thúc phải sau thời điểm bắt đầu.")
    public boolean isPeriodValid() {
      return startsAt == null || endsAt == null || endsAt.isAfter(startsAt);
    }
  }

  private final JdbcClient jdbc;
  private final AuditLog audit;
  private final OutboxWriter outbox;

  public CampaignAdminController(JdbcClient jdbc, AuditLog audit, OutboxWriter outbox) {
    this.jdbc = jdbc;
    this.audit = audit;
    this.outbox = outbox;
  }

  @GetMapping
  List<CampaignDto> list() {
    return jdbc.sql(SELECT + " ORDER BY starts_at DESC, id").query(CampaignDto.class).list();
  }

  @GetMapping("/{id}")
  ResponseEntity<CampaignDto> get(@PathVariable long id) {
    return ok(find(id));
  }

  @PostMapping
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CampaignDto> create(@Valid @RequestBody CampaignWrite body, @AuthenticationPrincipal CurrentActor actor) {
    long id = jdbc.sql("""
            INSERT INTO campaign (code, provider, external_ref, starts_at, ends_at) VALUES (?, ?, ?, ?, ?) RETURNING id""")
        .params(body.code(), body.provider(), body.externalRef(), ts(body.startsAt()), ts(body.endsAt()))
        .query(Long.class).single();
    CampaignDto after = find(id);
    emit(actor, "CREATE", null, after);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  @PatchMapping("/{id}")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CampaignDto> update(@PathVariable long id, @Valid @RequestBody CampaignWrite body,
                                     @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    CampaignDto before = find(id);
    if (before.code().equals(DEFAULT) && !body.code().equals(DEFAULT)) {
      // Links and CSV rows without a campaign resolve DEFAULT by code.
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "CAMPAIGN_DEFAULT_LOCKED",
          "Không thể đổi mã của chiến dịch mặc định.");
    }
    int rows = jdbc.sql("""
            UPDATE campaign SET code = ?, provider = ?, external_ref = ?, starts_at = ?, ends_at = ?,
                   version = version + 1, updated_at = now()
             WHERE id = ? AND version = ?""")
        .params(body.code(), body.provider(), body.externalRef(), ts(body.startsAt()), ts(body.endsAt()), id, expected)
        .update();
    return changed(rows, actor, "UPDATE", before);
  }

  @PostMapping("/{id}/activate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CampaignDto> activate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                       HttpServletRequest req) {
    return setEnabled(id, true, actor, req);
  }

  @PostMapping("/{id}/deactivate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<CampaignDto> deactivate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                         HttpServletRequest req) {
    return setEnabled(id, false, actor, req);
  }

  private ResponseEntity<CampaignDto> setEnabled(long id, boolean enabled, CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    CampaignDto before = find(id);
    int rows = jdbc.sql("""
            UPDATE campaign SET enabled = ?, version = version + 1, updated_at = now() WHERE id = ? AND version = ?""")
        .params(enabled, id, expected).update();
    return changed(rows, actor, enabled ? "ACTIVATE" : "DEACTIVATE", before);
  }

  private ResponseEntity<CampaignDto> changed(int rows, CurrentActor actor, String action, CampaignDto before) {
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    CampaignDto after = find(before.id());
    emit(actor, action, before, after);
    return ok(after);
  }

  private void emit(CurrentActor actor, String action, CampaignDto before, CampaignDto after) {
    audit.record(actor.id(), action, "CAMPAIGN", after.id(), before, after);
    outbox.append("CAMPAIGN_CHANGED", after.id(), after.version(),
        Map.of("aggregateId", after.id(), "version", after.version()));
  }

  private static final String SELECT =
      "SELECT id, code, provider, external_ref, starts_at, ends_at, enabled, version FROM campaign";

  private CampaignDto find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(CampaignDto.class).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy chiến dịch."));
  }

  private static Timestamp ts(Instant i) {
    return i == null ? null : Timestamp.from(i);
  }

  private static ResponseEntity<CampaignDto> ok(CampaignDto dto) {
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }
}

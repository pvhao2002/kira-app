package com.kira.smartlife.affiliate;

import com.kira.smartlife.affiliate.LinkService.AffiliateLink;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.identity.CurrentActor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Links are never edited in place: POST adds the next version for an offer and closes the open one. The approver is
 * always the caller, never a body field.
 */
@RestController
@RequestMapping("/api/v1/admin/links")
@PreAuthorize("hasRole('EDITOR')")
public class LinkAdminController {

  /** {@code campaignId} defaults to the DEFAULT campaign, {@code startsAt} to now. */
  public record LinkWrite(@NotNull Long offerId, @NotBlank @Size(max = LinkService.MAX_URL) String url, Long campaignId,
                          Instant startsAt) {}

  private final LinkService links;
  private final JdbcClient jdbc;
  private final Clock clock;

  public LinkAdminController(LinkService links, JdbcClient jdbc, Clock clock) {
    this.links = links;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  @GetMapping
  List<AffiliateLink> list(@RequestParam long offerId) {
    return links.listByOffer(offerId).stream().map(LinkAdminController::masked).toList();
  }

  @GetMapping("/{id}")
  ResponseEntity<AffiliateLink> get(@PathVariable long id) {
    return ok(links.find(id));
  }

  @PostMapping
  @PreAuthorize("hasRole('REVIEWER')")
  ResponseEntity<AffiliateLink> replace(@Valid @RequestBody LinkWrite body, @AuthenticationPrincipal CurrentActor actor) {
    long campaignId = body.campaignId() != null ? body.campaignId()
        : jdbc.sql("SELECT id FROM campaign WHERE code = 'DEFAULT'").query(Long.class).single();
    Instant startsAt = body.startsAt() != null ? body.startsAt() : clock.instant();
    AffiliateLink link = links.replace(body.offerId(), campaignId, body.url(), startsAt, actor.id());
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(link.version())).body(masked(link));
  }

  @PostMapping("/{id}/activate")
  @PreAuthorize("hasRole('REVIEWER')")
  ResponseEntity<AffiliateLink> activate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                         HttpServletRequest req) {
    return ok(links.setState(id, ETags.requireIfMatch(req), "ACTIVE", actor.id()));
  }

  @PostMapping("/{id}/deactivate")
  @PreAuthorize("hasRole('REVIEWER')")
  ResponseEntity<AffiliateLink> deactivate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                           HttpServletRequest req) {
    return ok(links.setState(id, ETags.requireIfMatch(req), "INACTIVE", actor.id()));
  }

  private static ResponseEntity<AffiliateLink> ok(AffiliateLink link) {
    return ResponseEntity.ok().eTag(ETags.of(link.version())).body(masked(link));
  }

  /** The affiliate URL is a secret (spec §13): admin responses carry only {@code host/…last4}. */
  static AffiliateLink masked(AffiliateLink l) {
    String url = l.url();
    String host = java.net.URI.create(url).getHost();
    String shown = (host == null ? "" : host) + "/\u2026" + url.substring(Math.max(0, url.length() - 4));
    return new AffiliateLink(l.id(), l.offerId(), l.campaignId(), shown, l.seq(), l.state(), l.approvedBy(),
        l.startsAt(), l.endsAt(), l.version());
  }
}

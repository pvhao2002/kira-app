package com.kira.smartlife.editorial.admin;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.ApiError.FieldError;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.common.PageDto;
import com.kira.smartlife.editorial.SlugService;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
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

/** Editor-curated product lists. EDITOR+ reads, REVIEWER+ writes (URL rule). PATCH replaces fields and items. */
@RestController
@RequestMapping("/api/v1/admin/collections")
public class CollectionAdminController {

  public static final String PUBLIC_PREFIX = "/bo-suu-tap/";

  public record Item(@NotNull Long productId, Long variantId, @NotBlank @Size(max = 500) @Pattern(regexp = "[^<>]*") String reason,
                     @NotNull @Min(1) @Max(1000) Integer rank) {}

  public record CollectionWrite(@Size(max = 120) @Pattern(regexp = SlugService.PATTERN) String slug,
                                @NotBlank @Size(max = 200) @Pattern(regexp = "[^<>]*") String title,
                                @Size(max = 2000) @Pattern(regexp = "[^<>]*") String intro,
                                @NotNull @Pattern(regexp = "PUBLIC|HIDDEN") String state,
                                @NotNull @Size(max = 100) List<@Valid @NotNull Item> items) {}

  public record CollectionDto(long id, String slug, String title, String intro, String state, long version,
                              List<Item> items) {}

  private final JdbcClient jdbc;
  private final SlugService slugs;
  private final AuditLog audit;
  private final OutboxWriter outbox;

  public CollectionAdminController(JdbcClient jdbc, SlugService slugs, AuditLog audit, OutboxWriter outbox) {
    this.jdbc = jdbc;
    this.slugs = slugs;
    this.audit = audit;
    this.outbox = outbox;
  }

  @GetMapping
  PageDto<CollectionDto> list(@RequestParam(defaultValue = "0") @Min(0) int page,
                              @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    List<Long> ids = jdbc.sql("SELECT id FROM collection ORDER BY id DESC LIMIT ? OFFSET ?")
        .params(size, (long) page * size).query(Long.class).list();
    return new PageDto<>(ids.stream().map(this::find).toList(), page, size);
  }

  @GetMapping("/{id}")
  ResponseEntity<CollectionDto> get(@PathVariable long id) {
    CollectionDto c = find(id);
    return ResponseEntity.ok().eTag(ETags.of(c.version())).body(c);
  }

  @PostMapping
  @Transactional
  ResponseEntity<CollectionDto> create(@Valid @RequestBody CollectionWrite body,
                                       @AuthenticationPrincipal CurrentActor actor) {
    checkRanks(body.items());
    String slug = body.slug() != null ? body.slug() : slugs.uniqueSlug("collection", body.title());
    long id = jdbc.sql("INSERT INTO collection (slug, title, intro, state) VALUES (?, ?, ?, ?) RETURNING id")
        .params(slug, body.title(), body.intro(), body.state()).query(Long.class).single();
    writeItems(id, body.items());
    CollectionDto after = changed(actor, "CREATE", null, id);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  @PatchMapping("/{id}")
  @Transactional
  ResponseEntity<CollectionDto> update(@PathVariable long id, @Valid @RequestBody CollectionWrite body,
                                       @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    checkRanks(body.items());
    CollectionDto before = find(id);
    if (body.slug() != null && !body.slug().equals(before.slug())) {
      slugs.redirect(PUBLIC_PREFIX + before.slug(), PUBLIC_PREFIX + body.slug(), actor.id());
    }
    int rows = jdbc.sql("""
            UPDATE collection SET slug = coalesce(?, slug), title = ?, intro = ?, state = ?, version = version + 1,
                   updated_at = now() WHERE id = ? AND version = ?""")
        .params(body.slug(), body.title(), body.intro(), body.state(), id, expected).update();
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    writeItems(id, body.items());
    CollectionDto after = changed(actor, "UPDATE", before, id);
    return ResponseEntity.ok().eTag(ETags.of(after.version())).body(after);
  }

  private static void checkRanks(List<Item> items) {
    Set<Integer> seen = new HashSet<>();
    List<FieldError> errors = new ArrayList<>();
    for (int i = 0; i < items.size(); i++) {
      if (!seen.add(items.get(i).rank())) {
        errors.add(new FieldError("items[" + i + "].rank", "DUPLICATE", "Thứ hạng bị trùng."));
      }
    }
    if (!errors.isEmpty()) {
      throw new DomainException("VALIDATION_FAILED", "Dữ liệu không hợp lệ.", errors);
    }
  }

  private void writeItems(long id, List<Item> items) {
    jdbc.sql("DELETE FROM collection_item WHERE collection_id = ?").param(id).update();
    for (Item it : items) {
      jdbc.sql("INSERT INTO collection_item (collection_id, product_id, variant_id, reason, rank) VALUES (?, ?, ?, ?, ?)")
          .params(id, it.productId(), it.variantId(), it.reason(), it.rank()).update();
    }
  }

  private CollectionDto changed(CurrentActor actor, String action, CollectionDto before, long id) {
    CollectionDto after = find(id);
    audit.record(actor.id(), action, "COLLECTION", id, before, after);
    outbox.append("COLLECTION_CHANGED", id, after.version(), Map.of("aggregateId", id, "version", after.version()));
    return after;
  }

  private CollectionDto find(long id) {
    List<Item> items = jdbc.sql("""
            SELECT product_id, variant_id, reason, rank FROM collection_item WHERE collection_id = ? ORDER BY rank""")
        .param(id).query((rs, row) -> new Item(rs.getLong("product_id"), rs.getObject("variant_id", Long.class),
            rs.getString("reason"), rs.getInt("rank"))).list();
    return jdbc.sql("SELECT id, slug, title, intro, state, version FROM collection WHERE id = ?").param(id)
        .query((rs, row) -> new CollectionDto(rs.getLong("id"), rs.getString("slug"), rs.getString("title"),
            rs.getString("intro"), rs.getString("state"), rs.getLong("version"), items))
        .optional().orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy bộ sưu tập."));
  }
}

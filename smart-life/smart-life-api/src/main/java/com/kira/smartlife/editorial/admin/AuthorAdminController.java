package com.kira.smartlife.editorial.admin;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.editorial.SlugService;
import com.kira.smartlife.identity.CurrentActor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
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
import org.springframework.web.bind.annotation.RestController;

/** Public author profiles (spec §7.2), separate from admin accounts. EDITOR+ reads to pick one; ADMIN writes. */
@RestController
@RequestMapping("/api/v1/admin/authors")
public class AuthorAdminController {

  public record AuthorWrite(@Size(max = 120) @Pattern(regexp = SlugService.PATTERN) String slug,
                            @NotBlank @Size(max = 100) @Pattern(regexp = "[^<>]*") String displayName,
                            @Size(max = 2000) @Pattern(regexp = "[^<>]*") String bio, Long adminUserId,
                            Long avatarMediaId) {}

  public record AuthorDto(long id, String slug, String displayName, String bio, Long adminUserId, Long avatarMediaId,
                          long version) {}

  private final JdbcClient jdbc;
  private final SlugService slugs;
  private final AuditLog audit;

  public AuthorAdminController(JdbcClient jdbc, SlugService slugs, AuditLog audit) {
    this.jdbc = jdbc;
    this.slugs = slugs;
    this.audit = audit;
  }

  @GetMapping
  List<AuthorDto> list() {
    return jdbc.sql(SELECT + " ORDER BY display_name, id").query(this::map).list();
  }

  @PostMapping
  @Transactional
  ResponseEntity<AuthorDto> create(@Valid @RequestBody AuthorWrite body, @AuthenticationPrincipal CurrentActor actor) {
    String slug = body.slug() != null ? body.slug() : slugs.uniqueSlug("author", body.displayName());
    long id = jdbc.sql("""
            INSERT INTO author_profile (slug, display_name, bio, admin_user_id, avatar_media_id)
            VALUES (?, ?, ?, ?, ?) RETURNING id""")
        .params(slug, body.displayName(), body.bio(), body.adminUserId(), body.avatarMediaId())
        .query(Long.class).single();
    AuthorDto after = find(id);
    audit.record(actor.id(), "CREATE", "AUTHOR", id, null, after);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  @PatchMapping("/{id}")
  @Transactional
  ResponseEntity<AuthorDto> update(@PathVariable long id, @Valid @RequestBody AuthorWrite body,
                                   @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    AuthorDto before = find(id);
    int rows = jdbc.sql("""
            UPDATE author_profile SET slug = coalesce(?, slug), display_name = ?, bio = ?, admin_user_id = ?,
                   avatar_media_id = ?, version = version + 1, updated_at = now() WHERE id = ? AND version = ?""")
        .params(body.slug(), body.displayName(), body.bio(), body.adminUserId(), body.avatarMediaId(), id, expected)
        .update();
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    AuthorDto after = find(id);
    audit.record(actor.id(), "UPDATE", "AUTHOR", id, before, after);
    return ResponseEntity.ok().eTag(ETags.of(after.version())).body(after);
  }

  private static final String SELECT = """
      SELECT id, slug, display_name, bio, admin_user_id, avatar_media_id, version FROM author_profile""";

  private AuthorDto find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(this::map).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy tác giả."));
  }

  private AuthorDto map(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
    return new AuthorDto(rs.getLong("id"), rs.getString("slug"), rs.getString("display_name"), rs.getString("bio"),
        rs.getObject("admin_user_id", Long.class), rs.getObject("avatar_media_id", Long.class), rs.getLong("version"));
  }
}

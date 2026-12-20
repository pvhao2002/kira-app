package com.kira.smartlife.discovery;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.common.PageDto;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.identity.Role;
import com.kira.smartlife.jobs.OutboxWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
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

/**
 * Search synonyms (spec §4.1 Search & SEO, §7 synonym_rule). An editor drafts and edits drafts; a reviewer activates,
 * deactivates and edits active rules. The ACTIVE set never holds two rules for one term, nor a cycle.
 */
@RestController
@RequestMapping("/api/v1/admin/synonyms")
@PreAuthorize("hasRole('EDITOR')")
public class SynonymAdminController {

  public record SynonymDto(long id, String term, List<String> expansions, String scope, String state,
                           Instant updatedAt, long version) {}

  public record SynonymWrite(@NotBlank @Size(max = 100) String term,
                             @NotEmpty @Size(max = 20) List<@NotBlank @Size(max = 100) String> expansions) {}

  private final JdbcClient jdbc;
  private final AuditLog audit;
  private final OutboxWriter outbox;

  public SynonymAdminController(JdbcClient jdbc, AuditLog audit, OutboxWriter outbox) {
    this.jdbc = jdbc;
    this.audit = audit;
    this.outbox = outbox;
  }

  /** The search normalizer, so a stored term matches the query tokens it expands (spec §8.2). */
  static String normalize(String s) {
    return VnNormalizer.normalize(s);
  }

  @GetMapping
  PageDto<SynonymDto> list(@RequestParam(required = false) @Pattern(regexp = "DRAFT|ACTIVE") String state,
                           @RequestParam(required = false) @Size(max = 100) String q,
                           @RequestParam(defaultValue = "0") @Min(0) int page,
                           @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    String like = q == null || q.isBlank() ? null
        // A substring filter over what admins typed, not a search token: wildcards stay literal.
        : "%" + java.text.Normalizer.normalize(q.strip(), java.text.Normalizer.Form.NFC).toLowerCase(java.util.Locale.ROOT)
            .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    List<SynonymDto> items = jdbc.sql(SELECT + " " + """
         WHERE (CAST(:state AS text) IS NULL OR state = :state)
           AND (CAST(:q AS text) IS NULL OR term_norm LIKE :q OR array_to_string(expansions, ' ') LIKE :q)
         ORDER BY updated_at DESC, id DESC LIMIT :size OFFSET :offset""")
        .param("state", state).param("q", like).param("size", size).param("offset", (long) page * size)
        .query(SynonymAdminController::map).list();
    return new PageDto<>(items, page, size);
  }

  @GetMapping("/{id}")
  ResponseEntity<SynonymDto> get(@PathVariable long id) {
    return ok(find(id));
  }

  @PostMapping
  @Transactional
  ResponseEntity<SynonymDto> create(@Valid @RequestBody SynonymWrite body, @AuthenticationPrincipal CurrentActor actor) {
    String term = normalize(body.term());
    String[] expansions = expansions(term, body.expansions());
    long id = jdbc.sql("INSERT INTO synonym_rule (term_norm, expansions, created_by) VALUES (?, ?, ?) RETURNING id")
        .params(term, expansions, actor.id()).query(Long.class).single();
    SynonymDto after = find(id);
    emit(actor, "CREATE", null, after);
    return ResponseEntity.status(HttpStatus.CREATED).eTag(ETags.of(after.version())).body(after);
  }

  @PatchMapping("/{id}")
  @Transactional
  ResponseEntity<SynonymDto> update(@PathVariable long id, @Valid @RequestBody SynonymWrite body,
                                    @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    String term = normalize(body.term());
    String[] expansions = expansions(term, body.expansions());
    lock();
    SynonymDto before = find(id);
    if (before.state().equals("ACTIVE")) {
      if (actor.role() == Role.EDITOR) {
        throw new DomainException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Chỉ người duyệt được sửa synonym đang bật.");
      }
      checkActivatable(id, term, Arrays.asList(expansions));
    }
    int rows = jdbc.sql("""
            UPDATE synonym_rule SET term_norm = ?, expansions = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ?""")
        .params(term, expansions, id, expected).update();
    return changed(rows, actor, "UPDATE", before);
  }

  @PostMapping("/{id}/activate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<SynonymDto> activate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                      HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    lock();
    SynonymDto before = find(id);
    checkActivatable(id, before.term(), before.expansions());
    return setState(id, expected, "ACTIVE", actor, before);
  }

  @PostMapping("/{id}/deactivate")
  @PreAuthorize("hasRole('REVIEWER')")
  @Transactional
  ResponseEntity<SynonymDto> deactivate(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                                        HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    return setState(id, expected, "DRAFT", actor, find(id));
  }

  private ResponseEntity<SynonymDto> setState(long id, long expected, String state, CurrentActor actor,
                                              SynonymDto before) {
    if (before.state().equals(state) && before.version() == expected) {
      return ResponseEntity.ok().eTag(ETags.of(before.version())).body(before); // already there: no version, audit or event
    }
    int rows = jdbc.sql("""
            UPDATE synonym_rule SET state = ?, version = version + 1, updated_at = now() WHERE id = ? AND version = ?""")
        .params(state, id, expected).update();
    return changed(rows, actor, state.equals("ACTIVE") ? "ACTIVATE" : "DEACTIVATE", before);
  }

  /** Normalized, de-duplicated; an expansion equal to the term is a one-rule cycle. */
  private static String[] expansions(String term, List<String> raw) {
    if (term.isEmpty()) {
      throw empty();
    }
    Set<String> out = new LinkedHashSet<>();
    for (String e : raw) {
      String x = normalize(e);
      if (x.isEmpty()) {
        throw empty();
      }
      out.add(x);
    }
    if (out.contains(term)) {
      throw cycle();
    }
    return out.toArray(String[]::new);
  }

  /** Punctuation only: nothing a query token could ever equal. */
  private static DomainException empty() {
    return new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "SYNONYM_EMPTY",
        "Từ khóa và từ mở rộng phải có chữ hoặc số.");
  }

  /** Serializes activations, so two reviewers cannot each close half of a cycle. */
  private void lock() {
    jdbc.sql("SELECT 1 FROM pg_advisory_xact_lock(hashtext('smart-life:synonym_rule'))").query(Integer.class).single();
  }

  /**
   * The ACTIVE set is acyclic, so a new cycle must pass through this rule: walk from its expansions through the
   * active rules and fail if the walk comes back to its term.
   */
  private void checkActivatable(long id, String term, List<String> expansions) {
    boolean taken = jdbc.sql("SELECT EXISTS (SELECT 1 FROM synonym_rule WHERE state = 'ACTIVE' AND term_norm = ? AND id <> ?)")
        .params(term, id).query(Boolean.class).single();
    if (taken) {
      throw new DomainException(HttpStatus.CONFLICT, "SYNONYM_TERM_ACTIVE",
          "Đã có synonym đang bật cho từ này. Hãy tắt hoặc sửa synonym đó trước.");
    }
    Map<String, List<String>> active = new HashMap<>();
    jdbc.sql("SELECT term_norm, expansions FROM synonym_rule WHERE state = 'ACTIVE' AND id <> ?").param(id)
        .query((rs, n) -> active.put(rs.getString(1), List.of((String[]) rs.getArray(2).getArray()))).list();
    Deque<String> todo = new ArrayDeque<>(expansions);
    Set<String> seen = new HashSet<>();
    while (!todo.isEmpty()) {
      String t = todo.pop();
      if (t.equals(term)) {
        throw cycle();
      }
      if (seen.add(t)) {
        todo.addAll(active.getOrDefault(t, List.of()));
      }
    }
  }

  private static DomainException cycle() {
    return new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "SYNONYM_CYCLE",
        "Synonym này tạo vòng mở rộng (từ quay lại chính nó).");
  }

  private ResponseEntity<SynonymDto> changed(int rows, CurrentActor actor, String action, SynonymDto before) {
    if (rows == 0) {
      throw ETags.versionConflict(find(before.id()));
    }
    SynonymDto after = find(before.id());
    emit(actor, action, before, after);
    return ok(after);
  }

  private void emit(CurrentActor actor, String action, SynonymDto before, SynonymDto after) {
    audit.record(actor.id(), action, "SYNONYM", after.id(), before, after);
    outbox.append("SYNONYM_CHANGED", after.id(), after.version(),
        Map.of("aggregateId", after.id(), "version", after.version()));
  }

  private static final String SELECT =
      "SELECT id, term_norm, expansions, scope, state, updated_at, version FROM synonym_rule";

  private static SynonymDto map(ResultSet rs, int row) throws SQLException {
    return new SynonymDto(rs.getLong("id"), rs.getString("term_norm"),
        List.of((String[]) rs.getArray("expansions").getArray()), rs.getString("scope"), rs.getString("state"),
        rs.getTimestamp("updated_at").toInstant(), rs.getLong("version"));
  }

  private SynonymDto find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(SynonymAdminController::map).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy synonym."));
  }

  private static ResponseEntity<SynonymDto> ok(SynonymDto dto) {
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }
}

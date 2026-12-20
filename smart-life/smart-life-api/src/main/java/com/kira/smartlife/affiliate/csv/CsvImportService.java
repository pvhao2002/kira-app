package com.kira.smartlife.affiliate.csv;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.affiliate.LinkService;
import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.Dates;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.config.SlProperties;
import com.kira.smartlife.jobs.OutboxWriter;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * CSV link import (spec §5.3): preview validates every line and stores the batch; commit applies a clean batch once.
 * Offers are keyed by {@code (source 'CSV', external_ref)}, so importing the same file again changes nothing.
 */
@Service
public class CsvImportService {

  public static final List<String> HEADER = List.of("external_ref", "product_slug", "variant_code", "shop_ref",
      "offer_ref", "price_vnd", "checked_at", "stock", "affiliate_url", "campaign_code", "expires_at");
  static final String SOURCE = "CSV";
  static final String PLATFORM = "shopee";
  static final int MAX_ROWS = 5000;

  public record LineError(int line, String field, String code) {}

  public record DiffLine(int line, String externalRef, String action) {}

  public record Preview(long batchId, String fileHash, List<DiffLine> diff, List<LineError> errors) {}

  public record CommitResult(long batchId, int created, int updated, int unchanged) {}

  /** A line that passed validation, with its references resolved. */
  record Row(int line, String externalRef, long variantId, long productId, String shopRef, String offerRef,
             Long priceVnd, Instant checkedAt, String stock, String url, long campaignId, Instant expiresAt) {}

  private final JdbcClient jdbc;
  private final SlProperties props;
  private final LinkService links;
  private final AuditLog audit;
  private final OutboxWriter outbox;
  private final ObjectMapper json;
  private final Clock clock;

  public CsvImportService(JdbcClient jdbc, SlProperties props, LinkService links, AuditLog audit, OutboxWriter outbox,
                          ObjectMapper json, Clock clock) {
    this.jdbc = jdbc;
    this.props = props;
    this.links = links;
    this.audit = audit;
    this.outbox = outbox;
    this.json = json;
    this.clock = clock;
  }

  @Transactional
  public Preview preview(byte[] file, long actorId) {
    String hash = sha256(file);
    List<LineError> errors = new ArrayList<>();
    List<Map<String, String>> raw = parse(file, errors);
    List<Row> rows = validate(raw, errors);
    List<DiffLine> diff = errors.isEmpty()
        ? rows.stream().map(r -> new DiffLine(r.line(), r.externalRef(), classify(r))).toList()
        : List.of();
    long batchId = jdbc.sql("""
            INSERT INTO import_batch (source, file_hash, status, rows_json, diff_json, errors_json, created_by)
            VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?::jsonb, ?) RETURNING id""")
        .params(SOURCE, hash, errors.isEmpty() ? "PREVIEWED" : "REJECTED", write(raw), write(diff), write(errors),
            actorId)
        .query(Long.class).single();
    return new Preview(batchId, hash, diff, errors);
  }

  /** Runs inside the caller's idempotency transaction. Lines are validated again: the catalog may have moved. */
  @Transactional
  public CommitResult commit(long batchId, long actorId) {
    Map<String, Object> batch = jdbc.sql("SELECT status, rows_json::text AS rows FROM import_batch WHERE id = ? FOR UPDATE")
        .param(batchId).query().listOfRows().stream().findFirst()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy lô nhập."));
    switch ((String) batch.get("status")) {
      case "REJECTED" -> throw new DomainException(HttpStatus.CONFLICT, "IMPORT_HAS_ERRORS",
          "Lô nhập có dòng lỗi nên không được áp dụng. Hãy sửa tệp và xem trước lại.");
      case "COMMITTED" -> throw new DomainException(HttpStatus.CONFLICT, "IMPORT_ALREADY_COMMITTED",
          "Lô nhập này đã được áp dụng.");
      default -> { }
    }
    List<LineError> errors = new ArrayList<>();
    List<Row> rows = validate(read((String) batch.get("rows")), errors);
    if (!errors.isEmpty()) {
      throw new DomainException(HttpStatus.CONFLICT, "IMPORT_STALE",
          "Dữ liệu đã thay đổi từ lúc xem trước. Hãy xem trước lại.");
    }
    int created = 0;
    int updated = 0;
    for (Row r : rows) {
      String action = classify(r);
      if (action.equals("NOOP")) {
        continue;
      }
      apply(r, actorId);
      if (action.equals("CREATE")) {
        created++;
      } else {
        updated++;
      }
    }
    jdbc.sql("UPDATE import_batch SET status = 'COMMITTED', committed_by = ?, committed_at = ? WHERE id = ?")
        .params(actorId, Timestamp.from(clock.instant()), batchId).update();
    CommitResult result = new CommitResult(batchId, created, updated, rows.size() - created - updated);
    audit.record(actorId, "IMPORT_COMMIT", "IMPORT_BATCH", batchId, null, result);
    return result;
  }

  // --- parsing ------------------------------------------------------------------------------------------------------

  /** RFC 4180 records, keyed by header. Line numbers count records, the header being line 1. */
  private List<Map<String, String>> parse(byte[] file, List<LineError> errors) {
    String text;
    try {
      text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
          .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(file)).toString();
    } catch (CharacterCodingException e) {
      errors.add(new LineError(1, null, "BAD_ENCODING"));
      return List.of();
    }
    if (text.startsWith("﻿")) {
      text = text.substring(1);
    }
    List<List<String>> records = CsvReader.read(text);
    if (records == null) {
      errors.add(new LineError(0, null, "BAD_CSV"));
      return List.of();
    }
    if (records.isEmpty() || !records.get(0).equals(HEADER)) {
      errors.add(new LineError(1, null, "BAD_HEADER"));
      return List.of();
    }
    if (records.size() - 1 > MAX_ROWS) {
      errors.add(new LineError(0, null, "TOO_MANY_ROWS"));
      return List.of();
    }
    List<Map<String, String>> out = new ArrayList<>();
    for (int i = 1; i < records.size(); i++) {
      List<String> rec = records.get(i);
      if (rec.size() == 1 && rec.get(0).isEmpty()) {
        continue; // blank line
      }
      Map<String, String> row = new LinkedHashMap<>();
      row.put("_line", String.valueOf(i + 1));
      if (rec.size() != HEADER.size()) {
        errors.add(new LineError(i + 1, null, "COLUMN_COUNT"));
        continue;
      }
      for (int c = 0; c < HEADER.size(); c++) {
        row.put(HEADER.get(c), rec.get(c).strip());
      }
      out.add(row);
    }
    return out;
  }

  // ponytail: vài truy vấn mỗi dòng (≤ 5000 dòng); gom slug/campaign thành một truy vấn nếu preview chậm
  private List<Row> validate(List<Map<String, String>> raw, List<LineError> errors) {
    List<Row> rows = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    Instant now = clock.instant();
    for (Map<String, String> m : raw) {
      int line = Integer.parseInt(m.get("_line"));
      int before = errors.size();
      String ref = required(m, "external_ref", line, errors);
      if (ref != null && !seen.add(ref)) {
        errors.add(new LineError(line, "external_ref", "DUPLICATE_REF"));
      }
      String slug = required(m, "product_slug", line, errors);
      String code = required(m, "variant_code", line, errors);
      String shopRef = required(m, "shop_ref", line, errors);
      long[] variant = slug == null || code == null ? null : resolveVariant(slug, code, line, errors);
      Long price = price(m.get("price_vnd"), line, errors);
      Instant checkedAt = date(m, "checked_at", true, line, errors);
      if (Dates.inFuture(checkedAt, clock)) {
        errors.add(new LineError(line, "checked_at", "DATE_IN_FUTURE"));
      }
      if (ref != null && variant != null && jdbc.sql(
          "SELECT EXISTS (SELECT 1 FROM offer WHERE source = ? AND external_ref = ? AND variant_id <> ?)")
          .params(SOURCE, ref, variant[0]).query(Boolean.class).single()) {
        // An offer keeps its variant (as in the admin API): its links and clicks belong to that variant.
        errors.add(new LineError(line, "variant_code", "OFFER_VARIANT_CHANGED"));
      }
      String stock = m.get("stock");
      if (!Set.of("IN_STOCK", "OUT_OF_STOCK", "UNKNOWN").contains(stock)) {
        errors.add(new LineError(line, "stock", "INVALID_STOCK"));
      }
      String url = m.get("affiliate_url");
      String urlProblem = LinkService.urlProblem(url, props.affiliateAllowedHosts());
      if (urlProblem != null) {
        errors.add(new LineError(line, "affiliate_url", urlProblem));
      }
      String campaignCode = m.get("campaign_code").isEmpty() ? "DEFAULT" : m.get("campaign_code");
      Optional<Long> campaign = jdbc.sql("SELECT id FROM campaign WHERE code = ?").param(campaignCode)
          .query(Long.class).optional();
      if (campaign.isEmpty()) {
        errors.add(new LineError(line, "campaign_code", "CAMPAIGN_NOT_FOUND"));
      }
      Instant expiresAt = date(m, "expires_at", false, line, errors);
      if (expiresAt != null && !expiresAt.isAfter(now)) {
        errors.add(new LineError(line, "expires_at", "EXPIRES_IN_PAST"));
      }
      for (String f : List.of("external_ref", "shop_ref", "offer_ref")) {
        if (m.get(f).length() > 120) {
          errors.add(new LineError(line, f, "TOO_LONG"));
        }
      }
      if (errors.size() == before) {
        rows.add(new Row(line, ref, variant[0], variant[1], shopRef, emptyToNull(m.get("offer_ref")), price,
            checkedAt, stock, url.strip(), campaign.get(), expiresAt));
      }
    }
    return rows;
  }

  private long[] resolveVariant(String slug, String code, int line, List<LineError> errors) {
    Optional<Long> product = jdbc.sql("SELECT id FROM product WHERE slug = ?").param(slug).query(Long.class).optional();
    if (product.isEmpty()) {
      errors.add(new LineError(line, "product_slug", "PRODUCT_NOT_FOUND"));
      return null;
    }
    Optional<Long> variant = jdbc.sql("SELECT id FROM variant WHERE product_id = ? AND code = ?")
        .params(product.get(), code).query(Long.class).optional();
    if (variant.isEmpty()) {
      errors.add(new LineError(line, "variant_code", "VARIANT_NOT_FOUND"));
      return null;
    }
    return new long[] {variant.get(), product.get()};
  }

  // --- applying -----------------------------------------------------------------------------------------------------

  /** CREATE when the offer is new, UPDATE when the offer or its open link differs, otherwise NOOP. */
  private String classify(Row r) {
    List<Map<String, Object>> found = jdbc.sql("""
            SELECT o.id, o.variant_id, s.external_id AS shop_ref, o.shop_offer_ref, o.price_vnd, o.stock, o.checked_at
              FROM offer o JOIN shop s ON s.id = o.shop_id
             WHERE o.source = ? AND o.external_ref = ?""").params(SOURCE, r.externalRef()).query().listOfRows();
    if (found.isEmpty()) {
      return "CREATE";
    }
    Map<String, Object> o = found.get(0);
    boolean same = ((Number) o.get("variant_id")).longValue() == r.variantId()
        && r.shopRef().equals(o.get("shop_ref"))
        && Objects.equals(r.offerRef(), o.get("shop_offer_ref"))
        && Objects.equals(r.priceVnd(), o.get("price_vnd") == null ? null : ((Number) o.get("price_vnd")).longValue())
        && r.stock().equals(o.get("stock"))
        && o.get("checked_at") instanceof Timestamp t && r.checkedAt().equals(t.toInstant())
        && openLinkMatches(((Number) o.get("id")).longValue(), r);
    return same ? "NOOP" : "UPDATE";
  }

  private boolean openLinkMatches(long offerId, Row r) {
    Timestamp now = Timestamp.from(clock.instant());
    return jdbc.sql("""
            SELECT EXISTS (SELECT 1 FROM affiliate_link
                            WHERE offer_id = ? AND campaign_id = ? AND state = 'ACTIVE' AND url = ?
                              AND starts_at <= ? AND ends_at IS NOT DISTINCT FROM ?)""")
        .params(offerId, r.campaignId(), r.url(), now, r.expiresAt() == null ? null : Timestamp.from(r.expiresAt()))
        .query(Boolean.class).single();
  }

  private void apply(Row r, long actorId) {
    long shopId = jdbc.sql("""
            INSERT INTO shop (platform, external_id, display_name) VALUES (?, ?, ?)
            ON CONFLICT (platform, external_id) DO UPDATE SET platform = excluded.platform
            RETURNING id""").params(PLATFORM, r.shopRef(), r.shopRef()).query(Long.class).single();
    long offerId = jdbc.sql("""
            INSERT INTO offer (variant_id, product_id, shop_id, source, external_ref, shop_offer_ref, price_vnd, stock,
                               checked_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (source, external_ref) DO UPDATE
               SET shop_id = excluded.shop_id,
                   shop_offer_ref = excluded.shop_offer_ref, price_vnd = excluded.price_vnd, stock = excluded.stock,
                   checked_at = excluded.checked_at, version = offer.version + 1, updated_at = now()
            RETURNING id""")
        .params(r.variantId(), r.productId(), shopId, SOURCE, r.externalRef(), r.offerRef(), r.priceVnd(), r.stock(),
            Timestamp.from(r.checkedAt()))
        .query(Long.class).single();
    long version = jdbc.sql("SELECT version FROM offer WHERE id = ?").param(offerId).query(Long.class).single();
    audit.record(actorId, "IMPORT", "OFFER", offerId, null, r);
    outbox.append("OFFER_CHANGED", offerId, version, Map.of("aggregateId", offerId, "version", version));
    if (!openLinkMatches(offerId, r)) {
      links.replace(offerId, r.campaignId(), r.url(), clock.instant(), r.expiresAt(), actorId);
    }
  }

  // --- helpers ------------------------------------------------------------------------------------------------------

  private static String required(Map<String, String> m, String field, int line, List<LineError> errors) {
    String v = m.get(field);
    if (v == null || v.isEmpty()) {
      errors.add(new LineError(line, field, "REQUIRED"));
      return null;
    }
    return v;
  }

  private static Long price(String v, int line, List<LineError> errors) {
    if (v == null || v.isEmpty()) {
      return null; // unknown price stays NULL
    }
    if (!v.matches("\\d{1,12}")) {
      errors.add(new LineError(line, "price_vnd", "INVALID_PRICE"));
      return null;
    }
    return Long.parseLong(v);
  }

  /** ISO-8601 with an explicit offset; a local time is ambiguous and rejected. */
  private static Instant date(Map<String, String> m, String field, boolean required, int line,
                              List<LineError> errors) {
    String v = m.get(field);
    if (v == null || v.isEmpty()) {
      if (required) {
        errors.add(new LineError(line, field, "REQUIRED"));
      }
      return null;
    }
    try {
      return OffsetDateTime.parse(v).toInstant();
    } catch (DateTimeParseException e) {
      errors.add(new LineError(line, field, "INVALID_DATE"));
      return null;
    }
  }

  private static String emptyToNull(String v) {
    return v == null || v.isEmpty() ? null : v;
  }

  private static String sha256(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private String write(Object value) {
    try {
      return json.writeValueAsString(value);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException(e);
    }
  }

  private List<Map<String, String>> read(String rows) {
    try {
      return json.readValue(rows, new TypeReference<>() {});
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("Stored import rows are unreadable", e);
    }
  }
}

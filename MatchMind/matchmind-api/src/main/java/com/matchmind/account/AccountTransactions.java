package com.matchmind.account;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.matchmind.security.Principals.UserPrincipal;
import com.matchmind.shared.ApiException;
import com.matchmind.shared.ApiTypes.PageMeta;
import com.matchmind.shared.Paging;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class AccountTransactions {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    public enum Type { CREDIT, DEBIT }
    /** Read from the source history only to drop pending and cancelled rows: the ledger stores successful ones. */
    public enum Status { PENDING, SUCCESS, CANCELLED }
    public record Row(@NotBlank @Size(max = 160) String reference, @NotNull Type type, @NotNull Status status,
                      @NotNull @Positive @Digits(integer = 16, fraction = 4) BigDecimal amount, @NotNull Instant occurredAt) {}
    public record Batch(@NotNull UUID importId, @NotEmpty @Size(max = 500) List<@NotNull @Valid Row> transactions) {}
    public record Entry(String reference, Type type, BigDecimal amount, Instant occurredAt) {}
    public record NewEntry(@NotBlank @Size(max = 160) String reference, @NotNull Type type,
                           @NotNull @Positive @Digits(integer = 16, fraction = 4) BigDecimal amount, @NotNull Instant occurredAt) {}
    public record Change(@NotBlank @Size(max = 160) String reference,
                         @NotNull @Positive @Digits(integer = 16, fraction = 4) BigDecimal amount, @NotNull Instant occurredAt) {}
    public record Summary(BigDecimal deposits, BigDecimal withdrawals, long depositCount, long withdrawalCount) {
        @JsonProperty
        public BigDecimal profit() { return withdrawals.subtract(deposits); }
    }
    public record Period(LocalDate periodStart, @JsonUnwrapped Summary totals) {}
    public record Reports(Summary allTime, List<Period> weekly, List<Period> monthly) {}
    public record Ledger(List<Entry> transactions, Reports reports, PageMeta meta) {}
    private record Image(UUID userId, byte[] importHash) {}
    private record Key(Type type, String reference) {}

    @Transactional
    public Map<String, Boolean> ingest(Batch batch) {
        var image = db.query("SELECT user_id, import_hash FROM account_images WHERE id=? FOR UPDATE",
            (rs, i) -> new Image(rs.getObject(1, UUID.class), rs.getBytes(2)), batch.importId())
            .stream().findFirst().orElseThrow(() -> ApiException.notFound("IMPORT_UNKNOWN", "Unknown image import"));
        byte[] hash;
        try {
            hash = MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(batch.transactions()));
        } catch (NoSuchAlgorithmException | JsonProcessingException e) {
            throw new IllegalStateException("Cannot fingerprint account transactions", e);
        }
        if (image.importHash() != null) {
            if (Arrays.equals(hash, image.importHash())) return Map.of("duplicate", true);
            throw ApiException.conflict("IMPORT_CHANGED", "This image has already been imported with different transactions");
        }
        for (Row row : canonical(batch.transactions())) {
            int matched = db.update("""
                INSERT INTO account_transactions(user_id,import_id,reference,type,amount,occurred_at)
                VALUES (?,?,?,?,?,?)
                ON CONFLICT (user_id,type,reference) DO UPDATE SET reference=excluded.reference
                WHERE account_transactions.amount=excluded.amount AND account_transactions.occurred_at=excluded.occurred_at
                """, image.userId(), batch.importId(), row.reference(), row.type().name(),
                row.amount(), Timestamp.from(row.occurredAt()));
            if (matched == 0) throw ApiException.conflict("REFERENCE_CONFLICT", "Existing transaction differs: " + row.reference());
        }
        db.update("UPDATE account_images SET import_hash=? WHERE id=?", hash, batch.importId());
        return Map.of("duplicate", false);
    }

    static List<Row> canonical(List<Row> rows) {
        Map<Key, Row> unique = new LinkedHashMap<>();
        for (Row row : rows) {
            if (row.status() != Status.SUCCESS) continue;
            Key key = new Key(row.type(), row.reference());
            Row previous = unique.put(key, row);
            if (previous != null && !previous.equals(row)) {
                throw ApiException.conflict("AMBIGUOUS_TRANSACTION", "Conflicting final rows for " + row.reference());
            }
        }
        return List.copyOf(unique.values());
    }

    @GetMapping(PATH)
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Ledger list(@AuthenticationPrincipal UserPrincipal user, @RequestParam(required = false) Integer page,
                       @RequestParam(required = false) Integer size) {
        int pageNumber = Paging.page(page);
        int pageSize = Paging.size(size);
        var entries = db.query("""
            SELECT reference, type, amount, occurred_at FROM account_transactions
            WHERE user_id=? ORDER BY occurred_at DESC,type,reference LIMIT ? OFFSET ?
            """, (rs, i) -> new Entry(rs.getString(1), Type.valueOf(rs.getString(2)),
            rs.getBigDecimal(3), rs.getTimestamp(4).toInstant()), user.id(), pageSize,
            (long) pageNumber * pageSize);
        var groups = db.query("""
            WITH periods AS (
                SELECT date_trunc('week', occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS week,
                       date_trunc('month', occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS month,
                       type, amount FROM account_transactions WHERE user_id=?
            )
            SELECT week, month, count(*) AS count,
                   coalesce(sum(amount) FILTER (WHERE type='CREDIT'),0) AS deposits,
                   coalesce(sum(amount) FILTER (WHERE type='DEBIT'),0) AS withdrawals,
                   count(*) FILTER (WHERE type='CREDIT') AS deposit_count,
                   count(*) FILTER (WHERE type='DEBIT') AS withdrawal_count
            FROM periods GROUP BY GROUPING SETS ((), (week), (month))
            ORDER BY week DESC NULLS FIRST, month DESC NULLS FIRST
            """, (rs, i) -> new Group(rs.getObject("week", LocalDate.class), rs.getObject("month", LocalDate.class),
            rs.getLong("count"), new Summary(rs.getBigDecimal("deposits"), rs.getBigDecimal("withdrawals"),
            rs.getLong("deposit_count"), rs.getLong("withdrawal_count"))), user.id());
        // The empty grouping set always yields one grand total, including for an empty account.
        Group total = groups.getFirst();
        List<Period> weekly = new ArrayList<>();
        List<Period> monthly = new ArrayList<>();
        for (Group group : groups) {
            if (group.week() != null) weekly.add(new Period(group.week(), group.summary()));
            if (group.month() != null) monthly.add(new Period(group.month(), group.summary()));
        }
        return new Ledger(entries, new Reports(total.summary(), weekly, monthly),
            Paging.response(entries, pageNumber, pageSize, total.count()).meta());
    }

    private static final String PATH = "/api/v1/account/transactions";

    /** Manual corrections by the signed-in admin, on their own ledger only. Manual rows have no import. */
    @PostMapping(PATH)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Entry add(@AuthenticationPrincipal UserPrincipal user, @Valid @RequestBody NewEntry entry) {
        int added = db.update("""
            INSERT INTO account_transactions(user_id,reference,type,amount,occurred_at) VALUES (?,?,?,?,?)
            ON CONFLICT (user_id,type,reference) DO NOTHING
            """, user.id(), entry.reference(), entry.type().name(), entry.amount(), Timestamp.from(entry.occurredAt()));
        if (added == 0) throw exists(entry.reference());
        return new Entry(entry.reference(), entry.type(), entry.amount(), entry.occurredAt());
    }

    @PutMapping(PATH + "/{type}/{reference}")
    @Transactional
    public Entry update(@AuthenticationPrincipal UserPrincipal user, @PathVariable Type type, @PathVariable String reference,
                        @Valid @RequestBody Change change) {
        int updated;
        try {
            updated = db.update("UPDATE account_transactions SET reference=?, amount=?, occurred_at=? "
                    + "WHERE user_id=? AND type=? AND reference=?", change.reference(), change.amount(),
                Timestamp.from(change.occurredAt()), user.id(), type.name(), reference);
        } catch (DuplicateKeyException e) {
            throw exists(change.reference());
        }
        if (updated == 0) throw notFound(reference);
        return new Entry(change.reference(), type, change.amount(), change.occurredAt());
    }

    @DeleteMapping(PATH + "/{type}/{reference}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@AuthenticationPrincipal UserPrincipal user, @PathVariable Type type, @PathVariable String reference) {
        if (db.update("DELETE FROM account_transactions WHERE user_id=? AND type=? AND reference=?",
            user.id(), type.name(), reference) == 0) throw notFound(reference);
    }

    private static ApiException exists(String reference) {
        return ApiException.conflict("TRANSACTION_EXISTS", "A transaction of this type already has reference " + reference);
    }

    private static ApiException notFound(String reference) {
        return ApiException.notFound("TRANSACTION_NOT_FOUND", "No transaction with reference " + reference);
    }

    private record Group(LocalDate week, LocalDate month, long count, Summary summary) {}
}

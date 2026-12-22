package com.db.kiragateway.dashboard;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.TextStyle;
import java.util.List;
import java.util.Locale;

@Repository
public class DashboardRepository {

    private final NamedParameterJdbcTemplate jdbc;

    public DashboardRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public BigDecimal netProfit(int userId) {
        var sql = """
                select coalesce(sum(
                    case
                        when type = 'deposit' then amount
                        when type = 'withdraw' then -amount
                        else 0
                    end
                ), 0) as net_profit
                from transactions
                where user_id = :user_id
                  and status = 'success'
                """;
        BigDecimal v = jdbc.queryForObject(sql,
                new MapSqlParameterSource("user_id", userId),
                BigDecimal.class);
        return v != null ? v : BigDecimal.ZERO;
    }

    public List<ProfitDayRow> profitByDay(int userId, LocalDateTime since) {
        var sql = """
                select date(transaction_at) as day,
                       coalesce(sum(
                           case
                               when type = 'deposit' then amount
                               when type = 'withdraw' then -amount
                               else 0
                           end
                       ), 0) as net_amount
                from transactions
                where user_id = :user_id
                  and status = 'success'
                  and transaction_at >= :since
                group by date(transaction_at)
                order by day asc
                """;
        return jdbc.query(sql,
                new MapSqlParameterSource("user_id", userId)
                        .addValue("since", Timestamp.valueOf(since)),
                this::mapProfitDay);
    }

    public List<TransactionActivityRow> recentTransactions(int userId, int limit) {
        var sql = """
                select type, amount, transaction_at, description
                from transactions
                where user_id = :user_id
                  and status = 'success'
                order by transaction_at desc, transaction_id desc
                limit :limit
                """;
        return jdbc.query(sql,
                new MapSqlParameterSource("user_id", userId).addValue("limit", limit),
                this::mapTransactionActivity);
    }

    public List<CardPaymentActivityRow> recentCardPayments(int userId, int limit) {
        var sql = """
                select p.amount, p.note, p.paid_at, p.created_at,
                       c.card_label, c.last_four
                from credit_card_payments p
                join credit_cards c on c.credit_card_id = p.credit_card_id
                where p.user_id = :user_id
                order by p.paid_at desc, p.payment_id desc
                limit :limit
                """;
        return jdbc.query(sql,
                new MapSqlParameterSource("user_id", userId).addValue("limit", limit),
                this::mapCardPaymentActivity);
    }

    public static String dayLabel(LocalDate date) {
        return date.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.ENGLISH);
    }

    private ProfitDayRow mapProfitDay(ResultSet rs, int rowNum) throws SQLException {
        var day = rs.getDate("day");
        return new ProfitDayRow(
                day != null ? day.toLocalDate() : null,
                rs.getBigDecimal("net_amount")
        );
    }

    private TransactionActivityRow mapTransactionActivity(ResultSet rs, int rowNum) throws SQLException {
        var at = rs.getTimestamp("transaction_at");
        return new TransactionActivityRow(
                rs.getString("type"),
                rs.getBigDecimal("amount"),
                at != null ? at.toLocalDateTime() : null,
                rs.getString("description")
        );
    }

    private CardPaymentActivityRow mapCardPaymentActivity(ResultSet rs, int rowNum) throws SQLException {
        var paid = rs.getDate("paid_at");
        var created = rs.getTimestamp("created_at");
        return new CardPaymentActivityRow(
                rs.getBigDecimal("amount"),
                rs.getString("note"),
                paid != null ? paid.toLocalDate().atStartOfDay() : null,
                created != null ? created.toLocalDateTime() : null,
                rs.getString("card_label"),
                rs.getString("last_four")
        );
    }

    public record ProfitDayRow(LocalDate day, BigDecimal netAmount) {
    }

    public record TransactionActivityRow(
            String type,
            BigDecimal amount,
            LocalDateTime transactionAt,
            String description
    ) {
    }

    public record CardPaymentActivityRow(
            BigDecimal amount,
            String note,
            LocalDateTime paidAt,
            LocalDateTime createdAt,
            String cardLabel,
            String lastFour
    ) {
    }
}

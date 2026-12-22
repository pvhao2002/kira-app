package com.db.kiragateway.dashboard;

import com.db.kiragateway.credit.CreditCardRepository;
import com.db.kiragateway.credit.CreditCardRow;
import com.db.kiragateway.credit.CreditCardScheduleUtil;
import com.db.kiragateway.dashboard.dto.DashboardActivityItemDto;
import com.db.kiragateway.dashboard.dto.DashboardCardHighlightDto;
import com.db.kiragateway.dashboard.dto.DashboardFinanceDto;
import com.db.kiragateway.dashboard.dto.DashboardProfitPointDto;
import com.db.kiragateway.dashboard.dto.DashboardResponse;
import com.db.kiragateway.dashboard.dto.DashboardSoccerDto;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

@Service
public class DashboardService {

    private static final int ACTIVITY_LIMIT = 8;
    private static final int CHART_DAYS = 7;

    private final DashboardRepository dashboardRepository;
    private final CreditCardRepository creditCardRepository;

    public DashboardService(DashboardRepository dashboardRepository, CreditCardRepository creditCardRepository) {
        this.dashboardRepository = dashboardRepository;
        this.creditCardRepository = creditCardRepository;
    }

    public DashboardResponse build(int userId, String username, String role) {
        boolean isAdmin = "admin".equalsIgnoreCase(role != null ? role.trim() : "");
        var finance = buildFinance(userId);
        DashboardSoccerDto soccer = null;
        List<DashboardProfitPointDto> profitChart = null;

        if (isAdmin) {
            soccer = buildSoccer(userId);
            profitChart = buildProfitChart(userId);
        }

        var recentActivity = buildRecentActivity(userId);

        return new DashboardResponse(
                username != null ? username : "",
                role != null ? role : "user",
                finance,
                soccer,
                profitChart,
                recentActivity
        );
    }

    private DashboardFinanceDto buildFinance(int userId) {
        List<CreditCardRow> cards = creditCardRepository.findAllByUserId(userId);
        BigDecimal totalOutstanding = BigDecimal.ZERO;
        BigDecimal totalLimit = BigDecimal.ZERO;
        LocalDate today = LocalDate.now();

        long minDaysUntilDue = Long.MAX_VALUE;
        String nextDueLabel = "";
        String nextStatementLabel = "";

        for (CreditCardRow card : cards) {
            if (card.outstandingBalance() != null) {
                totalOutstanding = totalOutstanding.add(card.outstandingBalance());
            }
            if (card.creditLimit() != null) {
                totalLimit = totalLimit.add(card.creditLimit());
            }
            LocalDate nextDue = CreditCardScheduleUtil.nextOccurrenceOfDay(today, card.paymentDueDay());
            long days = CreditCardScheduleUtil.daysUntil(today, nextDue);
            if (days < minDaysUntilDue) {
                minDaysUntilDue = days;
                nextDueLabel = CreditCardScheduleUtil.formatDdMm(nextDue);
                LocalDate nextStmt = CreditCardScheduleUtil.nextOccurrenceOfDay(today, card.statementDay());
                nextStatementLabel = CreditCardScheduleUtil.formatDdMm(nextStmt);
            }
        }

        int utilization = 0;
        if (totalLimit.compareTo(BigDecimal.ZERO) > 0) {
            utilization = totalOutstanding
                    .multiply(BigDecimal.valueOf(100))
                    .divide(totalLimit, 0, RoundingMode.HALF_UP)
                    .intValue();
        }

        if (cards.isEmpty()) {
            minDaysUntilDue = 0;
        }

        var highlights = cards.stream()
                .limit(2)
                .map(c -> new DashboardCardHighlightDto(
                        c.cardLabel(),
                        c.lastFour() != null ? c.lastFour() : ""
                ))
                .toList();

        return new DashboardFinanceDto(
                totalOutstanding,
                cards.size(),
                totalLimit,
                utilization,
                nextStatementLabel.isBlank() ? nextDueLabel : nextStatementLabel,
                minDaysUntilDue == Long.MAX_VALUE ? 0 : minDaysUntilDue,
                highlights
        );
    }

    private DashboardSoccerDto buildSoccer(int userId) {
        // Prediction counts stay 0 while the prediction tables are dropped.
        return new DashboardSoccerDto(0, 0, 0, dashboardRepository.netProfit(userId), 0, 0);
    }

    private List<DashboardProfitPointDto> buildProfitChart(int userId) {
        LocalDate today = LocalDate.now();
        LocalDate start = today.minusDays(CHART_DAYS - 1L);
        var rows = dashboardRepository.profitByDay(userId, start.atStartOfDay());

        var amountByDay = new java.util.HashMap<LocalDate, BigDecimal>();
        for (var row : rows) {
            if (row.day() != null) {
                amountByDay.put(row.day(), row.netAmount() != null ? row.netAmount() : BigDecimal.ZERO);
            }
        }

        var points = new ArrayList<DashboardProfitPointDto>();
        for (int i = 0; i < CHART_DAYS; i++) {
            LocalDate day = start.plusDays(i);
            BigDecimal amount = amountByDay.getOrDefault(day, BigDecimal.ZERO);
            points.add(new DashboardProfitPointDto(
                    DashboardRepository.dayLabel(day),
                    day.toString(),
                    amount
            ));
        }
        return points;
    }

    private List<DashboardActivityItemDto> buildRecentActivity(int userId) {
        var items = new ArrayList<ActivitySortable>();

        for (var tx : dashboardRepository.recentTransactions(userId, 5)) {
            items.add(new ActivitySortable(
                    tx.transactionAt(),
                    toTransactionActivity(tx)
            ));
        }

        for (var pay : dashboardRepository.recentCardPayments(userId, 5)) {
            items.add(new ActivitySortable(
                    pay.paidAt() != null ? pay.paidAt() : pay.createdAt(),
                    toCardPaymentActivity(pay)
            ));
        }

        return items.stream()
                .filter(i -> i.occurredAt() != null)
                .sorted(Comparator.comparing(ActivitySortable::occurredAt).reversed())
                .limit(ACTIVITY_LIMIT)
                .map(ActivitySortable::item)
                .toList();
    }

    private DashboardActivityItemDto toTransactionActivity(DashboardRepository.TransactionActivityRow tx) {
        String type = tx.type() != null ? tx.type().toLowerCase(Locale.ROOT) : "";
        boolean positive = "deposit".equals(type) || "bonus".equals(type);
        String title = switch (type) {
            case "deposit" -> "Nạp tiền";
            case "withdraw" -> "Rút tiền";
            case "bonus" -> "Thưởng";
            default -> "Giao dịch";
        };
        String subtitle = tx.description() != null && !tx.description().isBlank()
                ? tx.description().trim()
                : title;
        BigDecimal amount = tx.amount() != null ? tx.amount() : BigDecimal.ZERO;
        return new DashboardActivityItemDto(
                "transaction",
                title,
                subtitle,
                amount,
                tx.transactionAt() != null ? tx.transactionAt().toString() : null,
                positive
        );
    }

    private DashboardActivityItemDto toCardPaymentActivity(DashboardRepository.CardPaymentActivityRow pay) {
        String cardRef = pay.cardLabel() != null ? pay.cardLabel() : "Thẻ";
        if (pay.lastFour() != null && !pay.lastFour().isBlank()) {
            cardRef += " ****" + pay.lastFour();
        }
        String subtitle = pay.note() != null && !pay.note().isBlank()
                ? pay.note().trim()
                : "Thanh toán " + cardRef;
        LocalDateTime at = pay.paidAt() != null ? pay.paidAt() : pay.createdAt();
        BigDecimal amount = pay.amount() != null ? pay.amount() : BigDecimal.ZERO;
        return new DashboardActivityItemDto(
                "card_payment",
                "Thanh toán thẻ",
                subtitle,
                amount,
                at != null ? at.toString() : null,
                false
        );
    }

    private record ActivitySortable(LocalDateTime occurredAt, DashboardActivityItemDto item) {
    }
}

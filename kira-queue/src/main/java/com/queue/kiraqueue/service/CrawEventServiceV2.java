package com.queue.kiraqueue.service;

import com.queue.kiraqueue.util.OddConverter;
import com.queue.kiraqueue.crawl.EventCrawlService;
import com.queue.kiraqueue.config.BusinessException;
import com.queue.kiraqueue.dto.aiscore.CrawlOddsSnapshotDto;
import com.queue.kiraqueue.dto.aiscore.CrawlOddsTimelineGroupDto;
import com.queue.kiraqueue.dto.aiscore.CrawlOddsTimelineItemDto;
import com.queue.kiraqueue.dto.aiscore.MatchOddsResponseDto;
import com.queue.kiraqueue.util.JdbcBatchUtils;
import lombok.extern.java.Log;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;

@Log
@Service
public class CrawEventServiceV2 {

    private static final Set<String> SUPPORTED_ODDS_MARKETS = Set.of("hdc", "ou", "corner");
    private static final Set<String> IN_PLAY_STATUS_FALLBACK = Set.of("1H", "HT", "2H", "ET", "Penalties");

    // Transient AiScore failures (403/429/503, unexpected HTML, silent fetch failure) get a
    // bounded retry with increasing backoff before the crawl is marked failed. A Cloudflare
    // verification challenge is handled by the visible lane and is never retried automatically.
    // A genuinely empty odds response (no Bet365 offered) is not retried here.
    private static final int MAX_CRAWL_RETRIES = 3;
    private static final long[] RETRY_DELAYS_MS = {5_000L, 15_000L, 45_000L};
    private static final Set<String> TRANSIENT_ERROR_PREFIXES = Set.of(
            "AISCORE_UPSTREAM_UNAVAILABLE",
            "AISCORE_UNEXPECTED_RESPONSE",
            "AISCORE_ODDS_DETAIL_FETCH_FAILED"
    );

    private static final String SQL_SELECT_EVENT_BASE = """
            select e.event_id,
                   e.external_id                 match_id,
                   e.link,
                   e.has_odds,
                   e.has_odds_corner,
                   e.status,
                   coalesce(r.is_terminal, 0) as is_terminal,
                   coalesce(r.is_in_play, 0) as is_in_play
            from events e
            left join aiscore_match_status_ref r
              on r.status_type = 'status_id'
             and r.code = e.status_id
             and r.sport_id = 1
            """;

    private static final String SQL_SELECT_EVENT = SQL_SELECT_EVENT_BASE + "where e.event_id = :eventId\n";

    private static final String SQL_SELECT_EVENT_BY_EXTERNAL_ID =
            SQL_SELECT_EVENT_BASE + "where e.external_id = :externalId\n";

    private static final String SQL_LOCK_EVENT = "select event_id from events where event_id = :event_id for update";

    private static final String SQL_CLEAR_EVENT_ODDS_FLAGS = """
            update events
            set has_odds = false,
                has_odds_corner = false
            where event_id = :event_id
            """;

    private static final String SQL_DELETE_EVENT_ODDS = "delete from event_odds where event_id = :event_id";
    private static final String SQL_DELETE_EVENT_ODDS_TIMELINE = "delete from event_odds_timeline where event_id = :event_id";

    private static final String SQL_INSERT_EVENT_ODDS = """
            insert ignore into event_odds (event_id, type, market, line, price_a, price_b)
            values (:event_id, :type, :market, :line, :price_a, :price_b)
            """;

    private static final String SQL_INSERT_EVENT_ODDS_TIMELINE = """
            insert into event_odds_timeline (event_id, market, seq, line, price_a, price_b, goal, match_minute, crawled_at)
            values (:event_id, :market, :seq, :line, :price_a, :price_b, :goal, :match_minute, :crawled_at)
            """;

    private static final String SQL_DELETE_EVENT_CLAIM =
            "delete from event_claim where event_id = :event_id";

    private static final String SQL_UPDATE_EVENT_CLAIM = """
            update event_claim
            set status = :status,
                description = :description
            where event_id = :event_id
            """;

    private final NamedParameterJdbcTemplate jdbcTemplate;
    private final EventCrawlService eventCrawlService;

    public CrawEventServiceV2(
            NamedParameterJdbcTemplate jdbcTemplate,
            EventCrawlService eventCrawlService
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.eventCrawlService = eventCrawlService;
    }

    public void processEvent(long eventId) {
        var eventRow = loadEventRow(eventId);
        if (eventRow == null) {
            log.warning("CrawEventServiceV2 >> event not found: " + eventId);
            skippedEventClaim(eventId, "event not found");
            return;
        }
        if (!StringUtils.hasText(eventRow.link())) {
            log.warning("CrawEventServiceV2 >> event has no link: " + eventId);
            skippedEventClaim(eventId, "event has no link");
            return;
        }
        if (!eventRow.hasOdds()) {
            log.warning("CrawEventServiceV2 >> event no odds: " + eventId);
            skippedEventClaim(eventId, "event has no odds");
            return;
        }

        try {
            var matchId = extractMatchIdFromLink(eventRow.link());
            if (!StringUtils.hasText(matchId)) {
                log.warning("CrawEventServiceV2 >> cannot parse matchId from link: eventId=" + eventId);
                skippedEventClaim(eventId, "cannot parse matchId from link");
                return;
            }

            MatchOddsResponseDto response = crawlEventWithRetry(matchId, eventRow);
            if (response.isEmpty()) {
                log.warning("CrawEventServiceV2 >> empty odds crawl response (no Bet365?): eventId=" + eventId);
                failEventClaim(eventId, "empty odds crawl response (no Bet365?)");
                return;
            }
            persistCrawlResult(eventId, response);
            handleClaimAfterSuccess(eventRow);
        } catch (Exception ex) {
            log.log(Level.WARNING, "CrawEventServiceV2 >> failed eventId=" + eventId, ex);
            failEventClaim(eventId, "exception: " + ex.getMessage());
        }
    }

    public RecrawlOddsResult recrawlOdds(long eventId) {
        var eventRow = loadEventRow(eventId);
        if (eventRow == null) {
            throw BusinessException.notFound("Event not found: " + eventId);
        }
        if (!StringUtils.hasText(eventRow.link())) {
            throw new BusinessException("Event has no link: " + eventId);
        }

        var matchId = extractMatchIdFromLink(eventRow.link());
        if (!StringUtils.hasText(matchId)) {
            throw new BusinessException("Cannot parse matchId from link: eventId=" + eventId);
        }

        try {
            MatchOddsResponseDto response = crawlEventWithRetry(matchId, eventRow);
            if (response.isEmpty()) {
                throw new BusinessException("Empty odds crawl response (no Bet365?): eventId=" + eventId);
            }
            persistCrawlResult(eventId, response);
            int oddsRowCount = response.odds() == null ? 0 : response.odds().size();
            log.info("CrawEventServiceV2 >> recrawlOdds completed eventId=" + eventId + ", oddsRows=" + oddsRowCount);
            return new RecrawlOddsResult(true, null, oddsRowCount);
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BusinessException("Recrawl failed for eventId=" + eventId + ": " + ex.getMessage(), ex);
        }
    }

    private MatchOddsResponseDto crawlEventWithRetry(String matchId, EventRow eventRow) {
        for (int attempt = 1; ; attempt++) {
            try {
                return eventCrawlService.crawlEvent(matchId, eventRow);
            } catch (BusinessException ex) {
                if (!isTransientAiscoreError(ex) || attempt > MAX_CRAWL_RETRIES) {
                    throw ex;
                }
                long delayMs = RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)];
                log.warning("CrawEventServiceV2 >> transient AiScore error, retrying in " + delayMs
                        + "ms (attempt " + attempt + "/" + MAX_CRAWL_RETRIES + "): " + ex.getMessage());
                sleepUninterruptibly(delayMs);
            }
        }
    }

    private static boolean isTransientAiscoreError(BusinessException ex) {
        var message = ex.getMessage();
        if (message == null) {
            return false;
        }
        for (var prefix : TRANSIENT_ERROR_PREFIXES) {
            if (message.startsWith(prefix)) {
                return true;
            }
        }
        return false;
    }

    private static void sleepUninterruptibly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private EventRow loadEventRow(long eventId) {
        return queryEventRow(SQL_SELECT_EVENT, Map.of("eventId", eventId));
    }

    public EventRow loadEventRowByExternalId(String externalId) {
        return queryEventRow(SQL_SELECT_EVENT_BY_EXTERNAL_ID, Map.of("externalId", externalId));
    }

    private EventRow queryEventRow(String sql, Map<String, Object> params) {
        return jdbcTemplate.query(
                sql,
                params,
                (rs, rn) -> new EventRow(
                        rs.getLong("event_id"),
                        rs.getString("link"),
                        rs.getBoolean("has_odds"),
                        rs.getObject("has_odds_corner", Boolean.class),
                        rs.getString("status"),
                        rs.getInt("is_terminal"),
                        rs.getInt("is_in_play"),
                        rs.getString("match_id")
                )
        ).stream().findFirst().orElse(null);
    }

    public void failEventClaim(long eventId, String des) {
        updateEventClaim(eventId, "failed", des);
    }

    public void skippedEventClaim(long eventId, String des) {
        updateEventClaim(eventId, "skipped", des);
    }

    public void updateEventClaim(long eventId, String status, String des) {
        jdbcTemplate.update(SQL_UPDATE_EVENT_CLAIM, Map.of("event_id", eventId, "status", status, "description", des));
    }

    public void releaseEventClaim(long eventId) {
        jdbcTemplate.update(SQL_DELETE_EVENT_CLAIM, Map.of("event_id", eventId));
    }

    private void completeEventClaim(long eventId, String des) {
        updateEventClaim(eventId, "completed", des);
    }

    // Transactional only via the Spring proxy (extension controller); internal self-calls stay as before.
    // Lock order: the events row first (FOR UPDATE), then its child tables. Writers for the same event are
    // serialized across instances; without it, two "delete where event_id" on an empty range share gap locks
    // and their following inserts deadlock.
    @Transactional
    public void persistCrawlResult(long eventId, MatchOddsResponseDto response) {
        jdbcTemplate.queryForList(SQL_LOCK_EVENT, Map.of("event_id", eventId), Long.class);
        if (CollectionUtils.isEmpty(response.odds())) {
            clearEventOddsFlags(eventId);
        }
        persistOdds(eventId, response.odds(), response.oddsTimeline());
    }

    private static String extractMatchIdFromLink(String link) {
        var trimmed = link.strip();
        var lastSlash = trimmed.lastIndexOf('/');
        if (lastSlash < 0 || lastSlash == trimmed.length() - 1) {
            return null;
        }
        return trimmed.substring(lastSlash + 1);
    }

    private void clearEventOddsFlags(long eventId) {
        jdbcTemplate.update(SQL_CLEAR_EVENT_ODDS_FLAGS, Map.of("event_id", eventId));
    }

    private void handleClaimAfterSuccess(EventRow eventRow) {
        if (shouldReleaseClaimAfterSuccess(eventRow.playState())) {
            releaseEventClaim(eventRow.eventId());
        } else {
            completeEventClaim(eventRow.eventId(), "odds updated");
        }
    }

    private static boolean shouldReleaseClaimAfterSuccess(EventPlayState state) {
        if (state.isInPlay() == 1) {
            return true;
        }
        if (state.isTerminal() == 1) {
            return false;
        }
        if (StringUtils.hasText(state.status())) {
            if (IN_PLAY_STATUS_FALLBACK.contains(state.status())) {
                return true;
            }
            if ("FT".equalsIgnoreCase(state.status())) {
                return false;
            }
        }
        return false;
    }

    private void persistOdds(long eventId, List<CrawlOddsSnapshotDto> odds, CrawlOddsTimelineGroupDto timeline) {
        long persistStart = System.nanoTime();

        long deleteTimelineStart = System.nanoTime();
        jdbcTemplate.update(SQL_DELETE_EVENT_ODDS_TIMELINE, Map.of("event_id", eventId));
        long deleteTimelineMs = elapsedMillis(deleteTimelineStart);

        long deleteOddsStart = System.nanoTime();
        jdbcTemplate.update(SQL_DELETE_EVENT_ODDS, Map.of("event_id", eventId));
        long deleteOddsMs = elapsedMillis(deleteOddsStart);

        int oddsRows = 0;
        long oddsMs = 0;
        if (!CollectionUtils.isEmpty(odds)) {
            var oddsParams = odds.stream()
                    .filter(o -> isSupportedMarket(o.market()))
                    .filter(o -> StringUtils.hasText(o.type()))
                    .map(o -> new MapSqlParameterSource()
                            .addValue("event_id", eventId)
                            .addValue("type", normalizeOddsType(o.type()))
                            .addValue("market", o.market())
                            .addValue("line", homeLine(o.line()))
                            .addValue("price_a", o.priceA())
                            .addValue("price_b", o.priceB()))
                    .toList();
            oddsRows = oddsParams.size();
            long oddsStart = System.nanoTime();
            JdbcBatchUtils.batchInsertSafe(jdbcTemplate, SQL_INSERT_EVENT_ODDS, oddsParams);
            oddsMs = elapsedMillis(oddsStart);
        }

        var timelineParams = flattenTimeline(eventId, timeline);
        int timelineRows = timelineParams.size();
        long timelineMs = 0;
        if (!timelineParams.isEmpty()) {
            long timelineStart = System.nanoTime();
            JdbcBatchUtils.batchInsertSafe(jdbcTemplate, SQL_INSERT_EVENT_ODDS_TIMELINE, timelineParams);
            timelineMs = elapsedMillis(timelineStart);
        }

        log.info("persistOdds eventId=%d deleteTimelineMs=%d deleteOddsMs=%d oddsRows=%d oddsMs=%d timelineRows=%d timelineMs=%d totalMs=%d"
                .formatted(
                        eventId,
                        deleteTimelineMs,
                        deleteOddsMs,
                        oddsRows,
                        oddsMs,
                        timelineRows,
                        timelineMs,
                        elapsedMillis(persistStart)
                ));
    }

    /** The line columns are numbers: the home side of an hdc label ("-0.5/1#+0.5/1" is -0.75), the total otherwise. */
    private static BigDecimal homeLine(String line) {
        return StringUtils.hasText(line) ? BigDecimal.valueOf(OddConverter.convertLine(line.split("#")[0])) : null;
    }

    private static long elapsedMillis(long startNano) {
        return (System.nanoTime() - startNano) / 1_000_000L;
    }

    private List<MapSqlParameterSource> flattenTimeline(long eventId, CrawlOddsTimelineGroupDto timeline) {
        if (timeline == null) {
            return List.of();
        }
        var params = new ArrayList<MapSqlParameterSource>();
        appendTimelineItems(eventId, params, timeline.hdc());
        appendTimelineItems(eventId, params, timeline.ou());
        appendTimelineItems(eventId, params, timeline.corner());
        return params;
    }

    private void appendTimelineItems(
            long eventId,
            List<MapSqlParameterSource> params,
            List<CrawlOddsTimelineItemDto> items
    ) {
        if (CollectionUtils.isEmpty(items)) {
            return;
        }
        var defaultCrawledAt = LocalDateTime.now();
        for (CrawlOddsTimelineItemDto item : items) {
            if (!isSupportedMarket(item.market())) {
                continue;
            }
            params.add(new MapSqlParameterSource()
                    .addValue("event_id", eventId)
                    .addValue("market", item.market())
                    .addValue("seq", params.size()) // primary key (event_id, market, seq)
                    .addValue("line", homeLine(item.line()))
                    .addValue("price_a", item.priceA())
                    .addValue("price_b", item.priceB())
                    .addValue("goal", item.score())
                    .addValue("match_minute", item.matchMinute())
                    .addValue("crawled_at", parseCrawledAt(item.crawledAt(), defaultCrawledAt)));
        }
    }

    private static boolean isSupportedMarket(String market) {
        return StringUtils.hasText(market) && SUPPORTED_ODDS_MARKETS.contains(market);
    }

    private static String normalizeOddsType(String type) {
        return "ht".equals(type) ? "half-time" : type;
    }

    private static LocalDateTime parseCrawledAt(String crawledAt, LocalDateTime fallback) {
        if (!StringUtils.hasText(crawledAt)) {
            return fallback;
        }
        try {
            return OffsetDateTime.parse(crawledAt).toLocalDateTime();
        } catch (Exception ignored) {
            return fallback;
        }
    }

    public record EventRow(
            long eventId,
            String link,
            Boolean hasOdds,
            Boolean hasOddsCorner,
            String status,
            int isTerminal,
            int isInPlay,
            String matchId
    ) {
        EventPlayState playState() {
            return new EventPlayState(
                    status == null ? "-" : status,
                    isTerminal,
                    isInPlay
            );
        }
    }

    private record EventPlayState(String status, int isTerminal, int isInPlay) {
    }

    public record RecrawlOddsResult(boolean success, String message, int oddsRowCount) {
    }
}

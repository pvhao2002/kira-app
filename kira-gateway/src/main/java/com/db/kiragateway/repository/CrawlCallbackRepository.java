package com.db.kiragateway.repository;

import com.db.kiragateway.util.OddsLine;
import com.db.kiragateway.dto.*;
import com.db.kiragateway.util.DateUtil;
import com.db.kiragateway.util.JdbcBatchUtils;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.*;
import java.util.logging.Logger;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

@Repository
public class CrawlCallbackRepository {

    private static final Logger log = Logger.getLogger(CrawlCallbackRepository.class.getName());
    private final NamedParameterJdbcTemplate jdbc;
    private final JdbcClient jdbcClient;

    public CrawlCallbackRepository(NamedParameterJdbcTemplate jdbc, JdbcClient jdbcClient) {
        this.jdbc = jdbc;
        this.jdbcClient = jdbcClient;
    }

    // ─── crawl_date ───

    private static final String SQL_UPDATE_CRAWL_DATE = """
            INSERT INTO crawl_date(date, status, total_events, message)
            VALUES (:date, :status, :total_events, :message)
            ON DUPLICATE KEY UPDATE status = VALUES(status), total_events = VALUES(total_events), message = VALUES(message)
            """;

    public void updateCrawlDateStatus(String date, String status, int totalEvents, String message) {
        jdbc.update(SQL_UPDATE_CRAWL_DATE,
                new MapSqlParameterSource("date", date)
                        .addValue("status", status)
                        .addValue("total_events", totalEvents)
                        .addValue("message", message));
    }

    // ─── leagues ───

    private static final String SQL_INSERT_LEAGUE =
            """
                    INSERT IGNORE INTO leagues(league_name, logo_url, country, country_code_short)
                    SELECT :league_name, :logo_url, :country, :country_code_short FROM dual
                    WHERE NOT EXISTS (SELECT 1 FROM leagues WHERE league_name = :league_name)
                    """;

    private static final String SQL_SELECT_LEAGUES =
            "SELECT league_id, league_name FROM leagues WHERE league_name IN (:names) ORDER BY league_id";

    // ponytail: this callback carries no AiScore team/league id, so it can only match by name (lowest id wins).
    // Send the ids in CrawledEventDTO if two leagues/teams with one name must stay apart here too.
    public void batchInsertLeagues(List<MapSqlParameterSource> params) {
        JdbcBatchUtils.batchInsertSafe(jdbc, SQL_INSERT_LEAGUE, params);
    }

    public Map<String, Integer> selectLeagueIdsByName(List<String> names) {
        if (names.isEmpty()) return Map.of();
        return jdbc.query(SQL_SELECT_LEAGUES, Map.of("names", names),
                        (rs, rn) -> new Object[]{rs.getString("league_name"), rs.getInt("league_id")})
                .stream()
                .collect(Collectors.toMap(a -> (String) a[0], a -> (Integer) a[1], (x, y) -> x));
    }

    // ─── teams ───

    private static final String SQL_INSERT_TEAM =
            """
                    INSERT IGNORE INTO teams(team_name, logo_url)
                    SELECT :team_name, :logo_url FROM dual
                    WHERE NOT EXISTS (SELECT 1 FROM teams WHERE team_name = :team_name)
                    """;

    private static final String SQL_SELECT_TEAMS =
            "SELECT team_id, team_name FROM teams WHERE team_name IN (:names) ORDER BY team_id";

    public void batchInsertTeams(List<MapSqlParameterSource> params) {
        JdbcBatchUtils.batchInsertSafe(jdbc, SQL_INSERT_TEAM, params);
    }

    public Map<String, Integer> selectTeamIdsByName(List<String> names) {
        if (names.isEmpty()) return Map.of();
        return jdbc.query(SQL_SELECT_TEAMS, Map.of("names", names),
                        (rs, rn) -> new Object[]{rs.getString("team_name"), rs.getInt("team_id")})
                .stream()
                .collect(Collectors.toMap(a -> (String) a[0], a -> (Integer) a[1], (x, y) -> x));
    }

    // ─── events ───

    private static final String SQL_INSERT_EVENT = """
            INSERT IGNORE INTO events(external_id, league_id, home_id, away_id, event_name, event_date, status, link)
            VALUES (:exid, :league_id, :home_id, :away_id, :event_name, :event_date, :status, :link)
            """;

    private static final String SQL_SELECT_EVENT_IDS =
            "SELECT event_id, external_id FROM events WHERE external_id IN (:exids)";

    public void batchInsertEvents(List<MapSqlParameterSource> params) {
        JdbcBatchUtils.batchInsertSafe(jdbc, SQL_INSERT_EVENT, params);
    }

    public Map<String, Long> selectEventIdsByExternalId(List<String> externalIds) {
        if (externalIds.isEmpty()) return Map.of();
        return jdbc.query(SQL_SELECT_EVENT_IDS, Map.of("exids", externalIds),
                        (rs, rn) -> new Object[]{rs.getString("external_id"), rs.getLong("event_id")})
                .stream()
                .collect(Collectors.toMap(a -> (String) a[0], a -> (Long) a[1], (x, y) -> x));
    }

    // ─── event_result ───

    private static final String SQL_INSERT_EVENT_RESULT = """
            INSERT IGNORE INTO event_result(event_id, ht_home_goal, ht_away_goal, ft_home_goal, ft_away_goal,
                                     ft_home_corner, ft_away_corner, ht_result, ht_goal_str, ft_result, ft_goal_str)
            VALUES (:eventId, :htHomeGoal, :htAwayGoal, :ftHomeGoal, :ftAwayGoal, :ftHomeCorner, :ftAwayCorner,
                    :htResult, :htGoalStr, :ftResult, :ftGoalStr)
            """;

    public void batchInsertEventResults(List<MapSqlParameterSource> params) {
        JdbcBatchUtils.batchInsertSafe(jdbc, SQL_INSERT_EVENT_RESULT, params);
    }

    private static final String SQL_UPDATE_EVENT_RESULT_STATS = """
            UPDATE event_result SET
                ht_home_corner = :ht_home_corner, ht_away_corner = :ht_away_corner,
                ht_home_yellow_card = :ht_home_yellow_card, ht_away_yellow_card = :ht_away_yellow_card,
                ht_home_foul = :ht_home_foul, ht_away_foul = :ht_away_foul,
                ht_home_offside = :ht_home_offside, ht_away_offside = :ht_away_offside,
                ht_home_total_shot = :ht_home_total_shot, ht_away_total_shot = :ht_away_total_shot,
                ht_home_shot_on_target = :ht_home_shot_on_target, ht_away_shot_on_target = :ht_away_shot_on_target,
                ft_home_corner = :ft_home_corner, ft_away_corner = :ft_away_corner,
                ft_home_yellow_card = :ft_home_yellow_card, ft_away_yellow_card = :ft_away_yellow_card,
                ft_home_foul = :ft_home_foul, ft_away_foul = :ft_away_foul,
                ft_home_offside = :ft_home_offside, ft_away_offside = :ft_away_offside,
                ft_home_total_shot = :ft_home_total_shot, ft_away_total_shot = :ft_away_total_shot,
                ft_home_shot_on_target = :ft_home_shot_on_target, ft_away_shot_on_target = :ft_away_shot_on_target
            WHERE event_id = :event_id
            """;

    public void updateEventStats(long eventId, Map<String, int[]> htStats, Map<String, int[]> ftStats) {
        var p = new MapSqlParameterSource("event_id", eventId);
        for (String key : List.of("corner", "yellow_card", "foul", "offside", "total_shot", "shot_on_target")) {
            int[] htVal = htStats.getOrDefault(key, new int[]{0, 0});
            int[] ftVal = ftStats.getOrDefault(key, new int[]{0, 0});
            p.addValue("ht_home_" + key, htVal[0]);
            p.addValue("ht_away_" + key, htVal[1]);
            p.addValue("ft_home_" + key, ftVal[0]);
            p.addValue("ft_away_" + key, ftVal[1]);
        }
        jdbc.update(SQL_UPDATE_EVENT_RESULT_STATS, p);
    }

    // ─── event_odds + timeline ───

    private static final String SQL_DELETE_EVENT_ODDS = "DELETE FROM event_odds WHERE event_id = :event_id";
    private static final String SQL_DELETE_EVENT_ODDS_TIMELINE = "DELETE FROM event_odds_timeline WHERE event_id = :event_id";

    private static final String SQL_DELETE_MARKET_TIMELINE =
            "DELETE FROM event_odds_timeline WHERE event_id = :event_id AND market = :market";

    private static final String SQL_INSERT_EVENT_ODDS = """
            INSERT INTO event_odds(event_id, type, market, line, price_a, price_b)
            VALUES (:event_id, :type, :market, :line, :price_a, :price_b)
            ON DUPLICATE KEY UPDATE line = VALUES(line), price_a = VALUES(price_a), price_b = VALUES(price_b)
            """;

    private static final String SQL_INSERT_EVENT_ODDS_TIMELINE = """
            INSERT INTO event_odds_timeline(event_id, market, seq, line, price_a, price_b, match_minute, crawled_at)
            VALUES (:event_id, :market, :seq, :line, :price_a, :price_b, :match_minute, :crawled_at)
            """;

    public void deleteOddsForEvent(long eventId) {
        var params = Map.<String, Object>of("event_id", eventId);
        jdbc.update(SQL_DELETE_EVENT_ODDS_TIMELINE, params);
        jdbc.update(SQL_DELETE_EVENT_ODDS, params);
    }

    private static final Pattern LEADING_MINUTE = Pattern.compile("^\\s*(\\d+)");

    public void persistOddsForMarket(long eventId, String market, List<OddsTimelineItemDTO> timeline) {
        if (timeline == null || timeline.isEmpty()) return;

        jdbc.update(SQL_DELETE_MARKET_TIMELINE, Map.of("event_id", eventId, "market", market));

        var now = LocalDateTime.now();
        var timelineParams = IntStream.range(0, timeline.size())
                .mapToObj(seq -> {
                    var t = timeline.get(seq);
                    LocalDateTime crawledAt = (t.date() != null && !t.date().isBlank())
                            ? DateUtil.parseOddDate(t.date(), now)
                            : now;
                    return new MapSqlParameterSource()
                            .addValue("event_id", eventId)
                            .addValue("market", market)
                            .addValue("seq", seq)
                            .addValue("line", OddsLine.parse(t.line()))
                            .addValue("price_a", t.priceA())
                            .addValue("price_b", t.priceB())
                            .addValue("match_minute", t.matchMinute())
                            .addValue("crawled_at", crawledAt);
                })
                .toList();
        JdbcBatchUtils.batchInsertSafe(jdbc, SQL_INSERT_EVENT_ODDS_TIMELINE, timelineParams);

        boolean hasPrematch = timeline.stream()
                .anyMatch(t -> t.date() != null && !t.date().isBlank());

        var nullSnapshot = new OddsTimelineItemDTO(null, null, null, null, null);

        if (hasPrematch) {
            var first = timeline.stream()
                    .filter(t -> t.date() != null && !t.date().isBlank())
                    .findFirst()
                    .orElse(timeline.getFirst());
            var last = timeline.getLast();
            jdbc.update(SQL_INSERT_EVENT_ODDS, toEventOddsParams(eventId, "open", market, last));
            jdbc.update(SQL_INSERT_EVENT_ODDS, toEventOddsParams(eventId, "pre-match", market, first));
        } else {
            jdbc.update(SQL_INSERT_EVENT_ODDS, toEventOddsParams(eventId, "open", market, nullSnapshot));
            jdbc.update(SQL_INSERT_EVENT_ODDS, toEventOddsParams(eventId, "pre-match", market, nullSnapshot));
        }

        var htExplicit = timeline.stream()
                .filter(t -> t.matchMinute() != null && t.matchMinute().trim().equalsIgnoreCase("ht"))
                .findFirst();
        if (htExplicit.isPresent()) {
            jdbc.update(SQL_INSERT_EVENT_ODDS, toEventOddsParams(eventId, "half-time", market, htExplicit.get()));
        } else {
            timeline.stream()
                    .filter(t -> t.date() == null || t.date().isBlank())
                    .filter(t -> {
                        int m = leadingMinute(t.matchMinute());
                        return m >= 0 && m < 46;
                    })
                    .max(Comparator.comparingInt(t -> leadingMinute(t.matchMinute())))
                    .ifPresent(ht -> jdbc.update(SQL_INSERT_EVENT_ODDS, toEventOddsParams(eventId, "half-time", market, ht)));
        }
    }

    private static int leadingMinute(String matchMinute) {
        if (matchMinute == null || matchMinute.isBlank()) {
            return -1;
        }
        var m = LEADING_MINUTE.matcher(matchMinute.trim());
        return m.find() ? Integer.parseInt(m.group(1)) : -1;
    }

    private MapSqlParameterSource toEventOddsParams(long eventId, String type, String market, OddsTimelineItemDTO t) {
        return new MapSqlParameterSource()
                .addValue("event_id", eventId)
                .addValue("type", type)
                .addValue("market", market)
                .addValue("line", OddsLine.parse(t.line()))
                .addValue("price_a", t.priceA())
                .addValue("price_b", t.priceB());
    }

    // ─── event_crawl_failed ───

    private static final String SQL_INSERT_CRAWL_FAIL = """
            INSERT INTO event_crawl_failed(event_id, type, message)
            VALUES (:eventId, :type, :message)
            ON DUPLICATE KEY UPDATE message = VALUES(message)
            """;

    private static final String SQL_DELETE_CRAWL_FAIL =
            "DELETE FROM event_crawl_failed WHERE event_id = :eventId";

    public void insertCrawlFail(long eventId, String type, String message) {
        jdbc.update(SQL_INSERT_CRAWL_FAIL,
                Map.of("eventId", eventId, "type", type, "message", message));
    }

    public void deleteCrawlFail(long eventId) {
        jdbc.update(SQL_DELETE_CRAWL_FAIL, Map.of("eventId", eventId));
    }

    // ─── event_data_issue ───

    private static final String SQL_UPSERT_EVENT_DATA_ISSUE = """
            INSERT INTO event_data_issue (event_id, issue_type, description, recorded_at)
            VALUES (:eventId, :issueType, :description, :recordedAt)
            ON DUPLICATE KEY UPDATE description = VALUES(description),
                                    recorded_at = VALUES(recorded_at)
            """;

    public void upsertEventDataIssue(long eventId, String issueType, String description, LocalDateTime recordedAt) {
        jdbc.update(SQL_UPSERT_EVENT_DATA_ISSUE,
                new MapSqlParameterSource("eventId", eventId)
                        .addValue("issueType", issueType)
                        .addValue("description", description)
                        .addValue("recordedAt", recordedAt));
    }

    // ─── event info ───

    public Optional<EventInfoResponse> findEventInfo(long eventId) {
        return jdbcClient
                .sql("SELECT event_id, link, event_name, status FROM events WHERE event_id = :eid")
                .param("eid", eventId)
                .query((rs, rn) -> new EventInfoResponse(
                        rs.getLong("event_id"),
                        rs.getString("link"),
                        rs.getString("event_name"),
                        rs.getString("status")))
                .optional();
    }
}

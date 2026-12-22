package com.queue.kiraqueue.service;

import com.queue.kiraqueue.crawl.DateCrawlService;
import com.queue.kiraqueue.dto.aiscore.*;
import com.queue.kiraqueue.util.JdbcBatchUtils;
import lombok.extern.java.Log;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.logging.Level;
import java.util.stream.Collectors;

@Log
@Service
public class CrawDateServiceV2 {
    public static final String STATUS = "status";
    public static final String DONE = "done";
    public static final String FAILED = "failed";
    public static final String TOTAL_EVENTS = "total_events";
    public static final String ERROR_MESSAGE = "error_message";

    private static final int CANCELLED_STATUS_ID = 12;

    private static final String SQL_START_CRAWL_DATE = """
            insert into crawl_date (date, status, total_events, message)
            values (:date, 'in_progress', 0, null)
            on duplicate key update
                status = 'in_progress',
                total_events = 0,
                message = null
            """;

    private static final String SQL_CRAWL_DATE = """
            update crawl_date
            set status       = :status,
                total_events = :total_events,
                message      = :error_message
            where date = :date
            """;

    private static final String SQL_UPSERT_LEAGUE = """
            insert ignore into leagues (league_name, logo_url, country, country_code_short,
                                 external_id, has_stats, slug, sport_id, color)
            values (:league_name, :logo_url, :country, :country_code_short,
                    :external_id, :has_stats, :slug, :sport_id, :color)
            """;

    private static final String SQL_UPSERT_TEAM = """
            insert ignore into teams (team_name, logo_url, external_id, sport_id)
            values (:team_name, :logo_url, :external_id, :sport_id)
            """;

    private static final String SQL_UPSERT_EVENT = """
            insert into events (external_id, league_id, home_id, away_id,
                                event_name, event_date, status, status_id, link,
                                has_odds, has_odds_corner)
            values (:exid, :league_id, :home_id, :away_id,
                    :event_name, :event_date, :status, :status_id, :link,
                    :has_odds, :has_odds_corner)
            on duplicate key update
                league_id = values(league_id),
                home_id = values(home_id),
                away_id = values(away_id),
                event_name = values(event_name),
                event_date = values(event_date),
                status = values(status),
                status_id = values(status_id),
                link = values(link),
                has_odds = values(has_odds),
                has_odds_corner = values(has_odds_corner)
            """;

    private static final String SQL_UPSERT_EVENT_RESULT = """
            insert into event_result (event_id, ht_home_goal, ht_away_goal, ft_home_goal, ft_away_goal,
                                      ft_home_corner, ft_away_corner, ft_home_yellow_card, ft_away_yellow_card,
                                      ht_result, ht_goal_str, ft_result, ft_goal_str)
            values (:eventId, :htHomeGoal, :htAwayGoal, :ftHomeGoal, :ftAwayGoal,
                    :ftHomeCorner, :ftAwayCorner, :ftHomeYellowCard, :ftAwayYellowCard,
                    :htResult, :htGoalStr, :ftResult, :ftGoalStr)
            on duplicate key update
                ht_home_goal = values(ht_home_goal),
                ht_away_goal = values(ht_away_goal),
                ft_home_goal = values(ft_home_goal),
                ft_away_goal = values(ft_away_goal),
                ft_home_corner = values(ft_home_corner),
                ft_away_corner = values(ft_away_corner),
                ft_home_yellow_card = values(ft_home_yellow_card),
                ft_away_yellow_card = values(ft_away_yellow_card),
                ht_result = values(ht_result),
                ht_goal_str = values(ht_goal_str),
                ft_result = values(ft_result),
                ft_goal_str = values(ft_goal_str)
            """;

    private static final String SQL_SELECT_LEAGUES =
            "select league_id as id, external_id from leagues where external_id in (:exids)";

    private static final String SQL_SELECT_TEAMS =
            "select team_id as id, external_id from teams where external_id in (:exids)";

    private static final String SQL_SELECT_EVENT_IDS =
            "select event_id, external_id from events where external_id in (:exids)";

    private final NamedParameterJdbcTemplate jdbcTemplate;
    private final DateCrawlService dateCrawlService;
    private final AiscoreMatchStatusLabelCache statusLabelCache;

    public CrawDateServiceV2(
            NamedParameterJdbcTemplate jdbcTemplate,
            DateCrawlService dateCrawlService,
            AiscoreMatchStatusLabelCache statusLabelCache
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.dateCrawlService = dateCrawlService;
        this.statusLabelCache = statusLabelCache;
    }

    public void crawlDate(List<String> dates) {
        if (CollectionUtils.isEmpty(dates)) {
            return;
        }

        jdbcTemplate.batchUpdate(
                SQL_START_CRAWL_DATE,
                dates.stream()
                        .map(date -> new MapSqlParameterSource("date", date))
                        .toArray(MapSqlParameterSource[]::new)
        );

        for (String date : dates) {
            log.info("Start crawlDateV2 for date: " + date);
            long startTime = System.currentTimeMillis();
            int fetchedEvents = 0;
            try {
                var response = dateCrawlService.crawlDate(date);
                var events = response.events() == null ? List.<CrawledMatchBundleDto>of() : response.events();
                fetchedEvents = events.size();
                long persistStart = System.currentTimeMillis();
                persistEvents(events);
                updateCrawlDateStatus(date, DONE, fetchedEvents, null);
                log.info("CrawlDateV2 persist done for date=%s, %d events, took %.2f s".formatted(
                        date, fetchedEvents, (System.currentTimeMillis() - persistStart) / 1000.0));
            } catch (Exception ex) {
                log.log(Level.WARNING, "Error during crawlDateV2 fetch for date=" + date, ex);
                updateCrawlDateStatus(date, FAILED, 0, ex.getMessage());
            } finally {
                log.info("CrawlDateV2 fetch for date=%s has %d events, took %.2f s (persist scheduled async)".formatted(
                        date, fetchedEvents, (System.currentTimeMillis() - startTime) / 1000.0));
            }
        }
    }

    /**
     * Persist already-mapped matches (e.g. from the browser extension). Upsert by external_id, idempotent.
     * One transaction: the crawl_date upsert takes the row's X lock first, so concurrent requests for the
     * same date (any instance) run one after another instead of interleaving.
     */
    @Transactional
    public void persistDate(String date, List<CrawledMatchBundleDto> events) {
        var list = events == null ? List.<CrawledMatchBundleDto>of() : events;
        // ensure the crawl_date row exists; the final status write is a plain UPDATE
        jdbcTemplate.update(SQL_START_CRAWL_DATE, new MapSqlParameterSource("date", date));
        persistEvents(list);
        updateCrawlDateStatus(date, DONE, list.size(), null);
    }

    private void updateCrawlDateStatus(String date, String status, int totalEvents, String errorMessage) {
        jdbcTemplate.update(
                SQL_CRAWL_DATE,
                new MapSqlParameterSource("date", date)
                        .addValue(STATUS, status)
                        .addValue(TOTAL_EVENTS, totalEvents)
                        .addValue(ERROR_MESSAGE, errorMessage)
        );
    }

    private void persistEvents(List<CrawledMatchBundleDto> events) {
        if (CollectionUtils.isEmpty(events)) {
            return;
        }

        // Sorted maps/lists: every transaction locks rows in the same key order, so concurrent writers cannot deadlock on each other.
        // Keyed by AiScore id, never by name: "Premier League" or "Arsenal" exist in many countries.
        Map<String, MapSqlParameterSource> leagueParams = new TreeMap<>();
        Map<String, MapSqlParameterSource> teamParams = new TreeMap<>();
        for (CrawledMatchBundleDto bundle : events) {
            CrawlLeagueDto league = bundle.league();
            if (league != null && StringUtils.hasText(league.leagueName()) && StringUtils.hasText(league.externalId())) {
                leagueParams.putIfAbsent(league.externalId(), toLeagueParams(league));
            }
            addTeamParams(teamParams, bundle.homeTeam());
            addTeamParams(teamParams, bundle.awayTeam());
        }
        JdbcBatchUtils.batchInsertSafe(jdbcTemplate, SQL_UPSERT_LEAGUE, new ArrayList<>(leagueParams.values()));
        JdbcBatchUtils.batchInsertSafe(jdbcTemplate, SQL_UPSERT_TEAM, new ArrayList<>(teamParams.values()));
        Map<String, Integer> leagueIds = loadIds(SQL_SELECT_LEAGUES, leagueParams.keySet());
        Map<String, Integer> teamIds = loadIds(SQL_SELECT_TEAMS, teamParams.keySet());

        List<MapSqlParameterSource> eventParams = new ArrayList<>();
        for (CrawledMatchBundleDto bundle : events) {
            CrawlEventDto event = bundle.event();
            CrawlLeagueDto league = bundle.league();
            CrawlTeamDto homeTeam = bundle.homeTeam();
            CrawlTeamDto awayTeam = bundle.awayTeam();
            if (event == null || !StringUtils.hasText(event.externalId())) {
                continue;
            }
            Integer leagueId = league == null || league.externalId() == null ? null : leagueIds.get(league.externalId());
            Integer homeId = homeTeam == null || homeTeam.externalId() == null ? null : teamIds.get(homeTeam.externalId());
            Integer awayId = awayTeam == null || awayTeam.externalId() == null ? null : teamIds.get(awayTeam.externalId());
            eventParams.add(toEventParams(event, leagueId, homeId, awayId, statusLabelCache));
        }
        eventParams.sort(Comparator.comparing(p -> String.valueOf(p.getValue("exid"))));
        JdbcBatchUtils.batchInsertSafe(jdbcTemplate, SQL_UPSERT_EVENT, eventParams);

        List<String> exIds = eventParams.stream()
                .map(p -> p.getValue("exid"))
                .filter(Objects::nonNull)
                .map(Object::toString)
                .toList();
        Map<String, Long> eventIdByExId = jdbcTemplate.query(SQL_SELECT_EVENT_IDS, Map.of("exids", exIds),
                        (rs, rn) -> new Object[]{rs.getString("external_id"), rs.getLong("event_id")})
                .stream()
                .collect(Collectors.toMap(arr -> (String) arr[0], arr -> (Long) arr[1], (a, b) -> a));

        List<MapSqlParameterSource> resultParams = new ArrayList<>();
        for (CrawledMatchBundleDto bundle : events) {
            CrawlEventDto event = bundle.event();
            if (event == null || !StringUtils.hasText(event.externalId())) {
                continue;
            }
            Long eventId = eventIdByExId.get(event.externalId());
            if (eventId == null) {
                continue;
            }
            resultParams.add(toEventResultParams(eventId, bundle.result()));
        }
        JdbcBatchUtils.batchInsertSafe(jdbcTemplate, SQL_UPSERT_EVENT_RESULT, resultParams);
    }

    private Map<String, Integer> loadIds(String sql, Set<String> externalIds) {
        if (externalIds.isEmpty()) {
            return Map.of();
        }
        return jdbcTemplate.query(sql, Map.of("exids", externalIds), (ResultSetExtractor<Map<String, Integer>>) rs -> {
            var ids = new HashMap<String, Integer>();
            while (rs.next()) {
                ids.put(rs.getString("external_id"), rs.getInt("id"));
            }
            return ids;
        });
    }

    private static void addTeamParams(Map<String, MapSqlParameterSource> teamParams, CrawlTeamDto team) {
        if (team != null && StringUtils.hasText(team.teamName()) && StringUtils.hasText(team.externalId())) {
            teamParams.putIfAbsent(team.externalId(), toTeamParams(team));
        }
    }

    private static MapSqlParameterSource toLeagueParams(CrawlLeagueDto league) {
        return new MapSqlParameterSource()
                .addValue("league_name", league.leagueName())
                .addValue("logo_url", league.logoUrl())
                .addValue("country", league.country())
                .addValue("country_code_short", league.countryCodeShort())
                .addValue("external_id", league.externalId())
                .addValue("has_stats", league.hasStats())
                .addValue("slug", league.slug())
                .addValue("sport_id", league.sportId())
                .addValue("color", league.color());
    }

    private static MapSqlParameterSource toTeamParams(CrawlTeamDto team) {
        return new MapSqlParameterSource()
                .addValue("team_name", team.teamName())
                .addValue("logo_url", team.logoUrl())
                .addValue("external_id", team.externalId())
                .addValue("sport_id", team.sportId());
    }

    private static MapSqlParameterSource toEventParams(
            CrawlEventDto event,
            Integer leagueId,
            Integer homeId,
            Integer awayId,
            AiscoreMatchStatusLabelCache statusLabelCache
    ) {
        return new MapSqlParameterSource()
                .addValue("exid", event.externalId())
                .addValue("league_id", leagueId)
                .addValue("home_id", homeId)
                .addValue("away_id", awayId)
                .addValue("event_name", event.eventName())
                .addValue("event_date", parseEventDate(event.eventDate()))
                .addValue("status", statusLabelCache.resolveStatus(event.statusId(), event.status()))
                .addValue("status_id", event.statusId())
                .addValue("link", event.link())
                .addValue("has_odds", Boolean.TRUE.equals(event.hasOdds()))
                .addValue("has_odds_corner", Boolean.TRUE.equals(event.hasOddsCorner()));
    }

    private static MapSqlParameterSource toEventResultParams(Long eventId, CrawlEventResultDto result) {
        if (result == null) {
            return new MapSqlParameterSource("eventId", eventId);
        }
        return new MapSqlParameterSource()
                .addValue("eventId", eventId)
                .addValue("htHomeGoal", nullIfNegative(result.htHomeGoal()))
                .addValue("htAwayGoal", nullIfNegative(result.htAwayGoal()))
                .addValue("ftHomeGoal", nullIfNegative(result.ftHomeGoal()))
                .addValue("ftAwayGoal", nullIfNegative(result.ftAwayGoal()))
                .addValue("ftHomeCorner", nullIfNegative(result.ftHomeCorner()))
                .addValue("ftAwayCorner", nullIfNegative(result.ftAwayCorner()))
                .addValue("ftHomeYellowCard", nullIfNegative(result.ftHomeYellowCard()))
                .addValue("ftAwayYellowCard", nullIfNegative(result.ftAwayYellowCard()))
                .addValue("htResult", result.htResult())
                .addValue("htGoalStr", result.htGoalStr())
                .addValue("ftResult", result.ftResult())
                .addValue("ftGoalStr", result.ftGoalStr());
    }

    /** AiScore sends a negative count when it has no data: store unknown, not a false zero. */
    private static Integer nullIfNegative(Integer value) {
        return value == null || value < 0 ? null : value;
    }

    private static LocalDateTime parseEventDate(String eventDate) {
        if (!StringUtils.hasText(eventDate)) {
            return null;
        }
        return OffsetDateTime.parse(eventDate).toLocalDateTime();
    }

    private static boolean isCancelled(CrawlEventDto event) {
        if (event.statusId() != null && event.statusId() == CANCELLED_STATUS_ID) {
            return true;
        }
        return "Canceled".equalsIgnoreCase(event.status())
                || "CANCELLED".equalsIgnoreCase(event.status());
    }
}

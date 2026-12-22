package com.db.kiragateway.service;

import com.db.kiragateway.dto.crawl.CrawlEventResultDto;
import com.db.kiragateway.dto.crawl.CrawlIncidentsRequest;
import com.db.kiragateway.dto.crawl.CrawlMatchesRequest;
import com.db.kiragateway.repository.MatchPersistRepository;
import com.db.kiragateway.repository.OddsCrawlPersistRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

@Service
public class MatchPersistService {

    private static final ZoneId DB_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final MatchPersistRepository repo;
    private final OddsCrawlPersistRepository resultRepo;
    private final AiscoreMatchStatusLabelCache statusLabelCache;

    public MatchPersistService(MatchPersistRepository repo,
                               OddsCrawlPersistRepository resultRepo,
                               AiscoreMatchStatusLabelCache statusLabelCache) {
        this.repo = repo;
        this.resultRepo = resultRepo;
        this.statusLabelCache = statusLabelCache;
    }

    /** eventIds: AiScore id to events.event_id, needed to post odds and incidents. skipped: no id or no valid date. */
    public record SavedMatches(Map<String, Long> eventIds, List<String> skipped) {
    }

    /** Idempotent: posting the same matches again updates them. */
    @Transactional
    public SavedMatches saveMatches(CrawlMatchesRequest req) {
        // Sorted maps: concurrent requests lock rows in the same order, so they cannot deadlock on each other.
        var leagues = new TreeMap<String, MapSqlParameterSource>();
        var teams = new TreeMap<String, MapSqlParameterSource>();
        var matches = new TreeMap<String, CrawlMatchesRequest.Match>();
        var skipped = new ArrayList<String>();
        for (var match : req.events()) {
            var event = match.event();
            if (event == null || !StringUtils.hasText(event.externalId()) || toDbTime(event.eventDate()) == null) {
                skipped.add(event == null ? null : event.externalId());
                continue;
            }
            matches.put(event.externalId(), match);
            addLeague(leagues, match.league());
            addTeam(teams, match.homeTeam());
            addTeam(teams, match.awayTeam());
        }
        repo.insertLeagues(List.copyOf(leagues.values()));
        repo.insertTeams(List.copyOf(teams.values()));
        var leagueIds = repo.selectLeagueIds(leagues.keySet());
        var teamIds = repo.selectTeamIds(teams.keySet());

        repo.upsertEvents(matches.values().stream()
                .map(m -> toEventRow(m.event(),
                        m.league() == null ? null : leagueIds.get(m.league().externalId()),
                        m.homeTeam() == null ? null : teamIds.get(m.homeTeam().externalId()),
                        m.awayTeam() == null ? null : teamIds.get(m.awayTeam().externalId())))
                .toList());
        var eventIds = repo.selectEventIds(matches.keySet());
        var results = new TreeMap<Long, CrawlEventResultDto>();
        matches.forEach((externalId, match) -> {
            if (match.result() != null) {
                results.put(eventIds.get(externalId), match.result());
            }
        });
        if (!results.isEmpty()) {
            resultRepo.upsertEventResults(results);
        }
        return new SavedMatches(eventIds, skipped);
    }

    /** The request holds every incident of the match: it replaces what was stored. */
    @Transactional
    public void saveIncidents(long eventId, CrawlIncidentsRequest req) {
        if (!repo.eventExists(eventId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Event not found");
        }
        repo.replaceIncidents(eventId, req.incidents().stream()
                .map(i -> new MapSqlParameterSource("event_id", eventId)
                        .addValue("type", i.type())
                        .addValue("minute", i.minute())
                        .addValue("minute_display", i.minuteDisplay())
                        .addValue("period", i.period())
                        .addValue("team_side", i.teamSide())
                        .addValue("player_name", i.playerName())
                        .addValue("penalty", i.penalty())
                        .addValue("own_goal", i.ownGoal()))
                .toList());
    }

    private static void addLeague(Map<String, MapSqlParameterSource> rows, CrawlMatchesRequest.League league) {
        if (league == null || !StringUtils.hasText(league.externalId()) || !StringUtils.hasText(league.leagueName())) {
            return;
        }
        rows.putIfAbsent(league.externalId(), new MapSqlParameterSource("external_id", league.externalId())
                .addValue("league_name", league.leagueName())
                .addValue("logo_url", league.logoUrl())
                .addValue("country", league.country())
                .addValue("country_code_short", league.countryCodeShort())
                .addValue("has_stats", league.hasStats())
                .addValue("slug", league.slug())
                .addValue("sport_id", league.sportId())
                .addValue("color", league.color()));
    }

    private static void addTeam(Map<String, MapSqlParameterSource> rows, CrawlMatchesRequest.Team team) {
        if (team == null || !StringUtils.hasText(team.externalId()) || !StringUtils.hasText(team.teamName())) {
            return;
        }
        rows.putIfAbsent(team.externalId(), new MapSqlParameterSource("external_id", team.externalId())
                .addValue("team_name", team.teamName())
                .addValue("logo_url", team.logoUrl())
                .addValue("sport_id", team.sportId()));
    }

    private MapSqlParameterSource toEventRow(CrawlMatchesRequest.Event event, Integer leagueId, Integer homeId, Integer awayId) {
        return new MapSqlParameterSource("external_id", event.externalId())
                .addValue("league_id", leagueId)
                .addValue("home_id", homeId)
                .addValue("away_id", awayId)
                .addValue("event_name", event.eventName())
                .addValue("event_date", toDbTime(event.eventDate()))
                .addValue("status", statusLabelCache.resolveStatus(event.statusId(), event.status()))
                .addValue("status_id", event.statusId())
                .addValue("link", event.link())
                .addValue("has_odds", Boolean.TRUE.equals(event.hasOdds()))
                .addValue("has_odds_corner", Boolean.TRUE.equals(event.hasOddsCorner()));
    }

    /** Null when the date is missing or not ISO-8601 with an offset. */
    private static LocalDateTime toDbTime(String date) {
        if (!StringUtils.hasText(date)) {
            return null;
        }
        try {
            return OffsetDateTime.parse(date).atZoneSameInstant(DB_ZONE).toLocalDateTime();
        } catch (DateTimeParseException ex) {
            return null;
        }
    }
}

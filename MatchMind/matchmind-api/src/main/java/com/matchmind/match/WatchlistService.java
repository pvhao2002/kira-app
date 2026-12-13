package com.matchmind.match;

import com.matchmind.provider.ProviderService;
import com.matchmind.shared.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

/**
 * What the prediction job predicts: watched leagues and per-match overrides of the AiScore feed's matches, and which of
 * them are due now (PRE_MATCH shortly before kick-off, LIVE once past minute 20), once per agent.
 */
@Service
@RequiredArgsConstructor
public class WatchlistService {
    /** The job runs every 5 minutes and may start up to ~15 minutes late: a kick-off within this window is due. */
    static final Duration PRE_MATCH_WINDOW = Duration.ofMinutes(20);
    private static final Duration MAX_RANGE = Duration.ofDays(3);

    private final NamedParameterJdbcTemplate jdbc;
    private final ProviderService providers;

    public record WatchMatch(UUID id, String externalMatchId, String league, String homeTeam, String awayTeam,
                             Instant startTime, String status, boolean leagueWatched, Boolean override, boolean watched,
                             String leagueLogo, String homeLogo, String awayLogo) {
    }

    public record Watchlist(List<String> leagues, List<WatchMatch> matches) {
    }

    public record DueMatch(UUID matchId, String externalMatchId, String league, String homeTeam, String awayTeam,
                           Instant startTime, String stage) {
    }

    /** A match counts when it overrides to true, or its league is watched and it does not override to false. */
    private static final String WATCHED = """
        (wm.watched IS TRUE OR (wl.league IS NOT NULL AND wm.watched IS NOT FALSE))""";
    private static final String FROM = """
        FROM matches m
        LEFT JOIN watch_leagues wl ON wl.league = m.league
        LEFT JOIN watch_matches wm ON wm.match_id = m.id
        WHERE m.provider_id = :feed AND m.archived_at IS NULL""";

    public Watchlist list(Instant from, Instant to) {
        if (!to.isAfter(from) || Duration.between(from, to).compareTo(MAX_RANGE) > 0) {
            throw ApiException.badRequest("INVALID_RANGE", "to must be after from, at most 3 days later");
        }
        List<WatchMatch> matches = jdbc.query("SELECT m.id, m.external_match_id, m.league, m.home_team, m.away_team, "
            + "m.start_time, m.status, m.league_logo, m.home_logo, m.away_logo, wl.league IS NOT NULL AS league_watched, wm.watched AS override, " + WATCHED + " AS watched "
            + FROM + " AND m.start_time >= :from AND m.start_time < :to ORDER BY m.league, m.start_time, m.home_team",
            feed().addValue("from", from.atOffset(ZoneOffset.UTC)).addValue("to", to.atOffset(ZoneOffset.UTC)),
            (rs, i) -> new WatchMatch(rs.getObject("id", UUID.class), rs.getString("external_match_id"),
                rs.getString("league"), rs.getString("home_team"), rs.getString("away_team"),
                rs.getTimestamp("start_time").toInstant(), rs.getString("status"), rs.getBoolean("league_watched"),
                (Boolean) rs.getObject("override"), rs.getBoolean("watched"),
                rs.getString("league_logo"), rs.getString("home_logo"), rs.getString("away_logo")));
        List<String> leagues = jdbc.queryForList("SELECT league FROM watch_leagues ORDER BY league",
            new MapSqlParameterSource(), String.class);
        return new Watchlist(leagues, matches);
    }

    public void watchLeague(String league, boolean watched, UUID admin) {
        if (watched) {
            jdbc.update("INSERT INTO watch_leagues (league, created_by) VALUES (:l, :by) ON CONFLICT DO NOTHING",
                new MapSqlParameterSource("l", league).addValue("by", admin));
        } else {
            jdbc.update("DELETE FROM watch_leagues WHERE league = :l", new MapSqlParameterSource("l", league));
        }
    }

    /** {@code watched} null clears the override: the match follows its league again. */
    public void watchMatch(UUID matchId, Boolean watched, UUID admin) {
        MapSqlParameterSource p = feed().addValue("m", matchId).addValue("w", watched).addValue("by", admin);
        if (jdbc.queryForObject("SELECT count(*) FROM matches WHERE id = :m AND provider_id = :feed", p, Integer.class) == 0) {
            throw ApiException.notFound("MATCH_NOT_FOUND", "No AiScore feed match with this id");
        }
        if (watched == null) {
            jdbc.update("DELETE FROM watch_matches WHERE match_id = :m", p);
        } else {
            jdbc.update("""
                INSERT INTO watch_matches (match_id, watched, created_by) VALUES (:m, :w, :by)
                ON CONFLICT (match_id) DO UPDATE SET watched = EXCLUDED.watched, created_by = EXCLUDED.created_by, created_at = now()
                """, p);
        }
    }

    /**
     * Watched matches this agent ({@code provider}) has not predicted yet at this stage, matched on externalMatchId
     * because the agent stores its predictions under its own provider with the AiScore id. PRE_MATCH: kick-off within
     * {@link #PRE_MATCH_WINDOW}. LIVE: kicked off 20 to 110 minutes ago (the agent checks the real minute on AiScore).
     */
    public List<DueMatch> due(String provider) {
        MapSqlParameterSource p = feed().addValue("agent", provider)
            .addValue("preUntil", Instant.now().plus(PRE_MATCH_WINDOW).atOffset(ZoneOffset.UTC));
        return jdbc.query("""
            SELECT m.id, m.external_match_id, m.league, m.home_team, m.away_team, m.start_time, s.stage
            FROM matches m
            LEFT JOIN watch_leagues wl ON wl.league = m.league
            LEFT JOIN watch_matches wm ON wm.match_id = m.id
            CROSS JOIN LATERAL (SELECT CASE
                WHEN m.start_time > now() AND m.start_time <= :preUntil THEN 'PRE_MATCH'
                WHEN m.start_time <= now() - interval '20 minutes' AND m.start_time > now() - interval '110 minutes' THEN 'LIVE'
              END AS stage) s
            WHERE m.provider_id = :feed AND m.archived_at IS NULL AND m.result_updated_at IS NULL
              AND m.status IN ('SCHEDULED', 'LIVE') AND s.stage IS NOT NULL
              AND (wm.watched IS TRUE OR (wl.league IS NOT NULL AND wm.watched IS NOT FALSE))
              AND NOT EXISTS (SELECT 1 FROM predictions p
                  JOIN matches pm ON pm.id = p.match_id JOIN providers pr ON pr.id = p.provider_id
                  WHERE pm.external_match_id = m.external_match_id AND pr.code = :agent AND p.prediction_type = s.stage)
            ORDER BY m.start_time, m.external_match_id
            """, p, (rs, i) -> new DueMatch(rs.getObject("id", UUID.class), rs.getString("external_match_id"),
                rs.getString("league"), rs.getString("home_team"), rs.getString("away_team"),
                rs.getTimestamp("start_time").toInstant(), rs.getString("stage")));
    }

    private MapSqlParameterSource feed() {
        return new MapSqlParameterSource("feed", providers.resolve(MatchFeedController.PROVIDER));
    }
}

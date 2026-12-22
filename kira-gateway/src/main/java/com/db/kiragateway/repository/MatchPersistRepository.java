package com.db.kiragateway.repository;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Saves crawled matches keyed by AiScore id. A failed row throws, so the caller's transaction rolls back. */
@Repository
public class MatchPersistRepository {

    private static final String SQL_INSERT_LEAGUE = """
            insert ignore into leagues (league_name, logo_url, country, country_code_short,
                                        external_id, has_stats, slug, sport_id, color)
            values (:league_name, :logo_url, :country, :country_code_short,
                    :external_id, :has_stats, :slug, :sport_id, :color)
            """;

    private static final String SQL_INSERT_TEAM = """
            insert ignore into teams (team_name, logo_url, external_id, sport_id)
            values (:team_name, :logo_url, :external_id, :sport_id)
            """;

    private static final String SQL_UPSERT_EVENT = """
            insert into events (external_id, league_id, home_id, away_id, event_name, event_date,
                                status, status_id, link, has_odds, has_odds_corner)
            values (:external_id, :league_id, :home_id, :away_id, :event_name, :event_date,
                    :status, :status_id, :link, :has_odds, :has_odds_corner)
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

    private static final String SQL_INSERT_INCIDENT = """
            insert into event_incident (event_id, incident_type, minute, minute_display, period,
                                        team_side, player_name, is_penalty, is_own_goal)
            values (:event_id, :type, :minute, :minute_display, :period,
                    :team_side, :player_name, :penalty, :own_goal)
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public MatchPersistRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void insertLeagues(List<MapSqlParameterSource> rows) {
        batch(SQL_INSERT_LEAGUE, rows);
    }

    public void insertTeams(List<MapSqlParameterSource> rows) {
        batch(SQL_INSERT_TEAM, rows);
    }

    public void upsertEvents(List<MapSqlParameterSource> rows) {
        batch(SQL_UPSERT_EVENT, rows);
    }

    public Map<String, Integer> selectLeagueIds(Collection<String> externalIds) {
        return selectIds("select external_id, league_id from leagues where external_id in (:ids)", externalIds, Integer.class);
    }

    public Map<String, Integer> selectTeamIds(Collection<String> externalIds) {
        return selectIds("select external_id, team_id from teams where external_id in (:ids)", externalIds, Integer.class);
    }

    public Map<String, Long> selectEventIds(Collection<String> externalIds) {
        return selectIds("select external_id, event_id from events where external_id in (:ids)", externalIds, Long.class);
    }

    public boolean eventExists(long eventId) {
        return !jdbc.queryForList("select 1 from events where event_id = :id", Map.of("id", eventId), Integer.class).isEmpty();
    }

    public void replaceIncidents(long eventId, List<MapSqlParameterSource> rows) {
        jdbc.update("delete from event_incident where event_id = :id", Map.of("id", eventId));
        batch(SQL_INSERT_INCIDENT, rows);
    }

    private void batch(String sql, List<MapSqlParameterSource> rows) {
        if (!rows.isEmpty()) {
            jdbc.batchUpdate(sql, rows.toArray(MapSqlParameterSource[]::new));
        }
    }

    private <T> Map<String, T> selectIds(String sql, Collection<String> externalIds, Class<T> type) {
        var ids = new HashMap<String, T>();
        if (!externalIds.isEmpty()) {
            jdbc.query(sql, Map.of("ids", externalIds), rs -> {
                ids.put(rs.getString(1), rs.getObject(2, type));
            });
        }
        return ids;
    }
}

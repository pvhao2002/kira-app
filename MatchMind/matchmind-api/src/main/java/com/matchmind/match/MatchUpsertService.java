package com.matchmind.match;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.matchmind.external.ExternalDtos.MatchInfo;
import com.matchmind.prediction.PredictionValidator;
import com.matchmind.shared.ApiException;
import com.matchmind.shared.TextRules;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Finds or creates the match an agent callback is about (a prediction or an AI parlay leg) and links it to its
 * fixture. Runs inside the caller's transaction.
 */
@Service
@RequiredArgsConstructor
public class MatchUpsertService {
    public static final String UNKNOWN_LEAGUE = "Unknown league";
    /** A screenshot of the same teams within this time of a known match is that match. */
    private static final Duration SAME_MATCH_WINDOW = Duration.ofHours(12);
    private static final int HALF_TIME_BREAK_MINUTES = 15;
    /** The match is over and its result is known: predictions are refused. */
    private static final Set<String> FINAL_STATUSES = Set.of("FINISHED", "CANCELLED");
    /** The match will not change by itself any more: a prediction must not overwrite its status. */
    private static final Set<String> RESULT_STATUSES = Set.of("FINISHED", "CANCELLED", "POSTPONED");

    private final MatchRepository matches;
    private final FixtureService fixtures;
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;

    /**
     * Insert-if-absent then lock, so concurrent callbacks for a new match never collide. Descriptive fields follow
     * the latest callback; status is only taken from predictions until the results API has spoken, and results
     * (scores) are never touched here.
     */
    public Match upsert(UUID providerId, MatchInfo m, String type, Integer matchMinute, Instant predictedAt) {
        String status = m.status() != null ? m.status() : ("LIVE".equals(type) ? "LIVE" : "SCHEDULED");
        String home = TextRules.clean(m.homeTeam());
        String away = TextRules.clean(m.awayTeam());
        String league = m.league() == null || TextRules.clean(m.league()).isEmpty() ? null : TextRules.league(TextRules.clean(m.league()));
        Instant start = m.startTime() != null ? m.startTime() : estimatedKickOff(matchMinute, predictedAt);
        String externalId = m.externalMatchId() != null ? m.externalMatchId() : externalIdByTeams(providerId, home, away, start);
        boolean created = jdbc.update("""
            INSERT INTO matches (provider_id, external_match_id, league, home_team, away_team, start_time, status)
            VALUES (:provider, :ext, :league, :home, :away, :start, :status)
            ON CONFLICT (provider_id, external_match_id) DO NOTHING
            """, new MapSqlParameterSource().addValue("provider", providerId).addValue("ext", externalId)
            .addValue("league", league != null ? league : UNKNOWN_LEAGUE).addValue("home", home).addValue("away", away)
            .addValue("start", Timestamp.from(start)).addValue("status", status)) == 1;
        Match match = matches.lockByProviderAndExternalId(providerId, externalId).orElseThrow();
        // Picks made after the result is known would never settle and could game the win rate.
        if (match.getResultUpdatedAt() != null && FINAL_STATUSES.contains(match.getStatus())) {
            throw ApiException.conflict("MATCH_ALREADY_FINAL",
                "This match is already " + match.getStatus() + "; predictions are no longer accepted for it");
        }
        if (!created) checkSameTeams(match, home, away);
        if ("PRE_MATCH".equals(type) && m.startTime() == null && predictedAt.isAfter(match.getStartTime())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Prediction payload is invalid",
                Map.of("predictedAt", "a PRE_MATCH prediction must be made before the match's kick-off (" + match.getStartTime() + ")"));
        }
        // Missing details never overwrite known ones: an estimated kick-off only applies to a new match. Team names
        // keep the spelling first seen (they are equal by teamKey here).
        if (league != null) match.setLeague(league);
        boolean resultKnown = match.getResultUpdatedAt() != null
            || RESULT_STATUSES.contains(match.getStatus());
        Instant newStart = m.startTime() == null ? null : m.startTime().truncatedTo(ChronoUnit.MICROS); // TIMESTAMPTZ precision
        boolean moved = newStart != null && !newStart.equals(match.getStartTime());
        // A new kick-off for a postponed match means it was rescheduled: it is open for predictions again.
        String newStatus = !resultKnown || (moved && "POSTPONED".equals(match.getStatus())) ? status : match.getStatus();
        if (moved) {
            recordKickOffMove(match, newStart, newStatus);
            match.setStartTime(newStart);
        }
        match.setStatus(newStatus);
        Match saved = matches.saveAndFlush(match);
        UUID fixture = fixtures.linkOnIngest(saved);
        // Same game, another provider's id: a final result there would later be shared to this row and settle these picks.
        String finalStatus = jdbc.queryForList("""
            SELECT status FROM matches WHERE fixture_id = :f AND id <> :id
              AND result_updated_at IS NOT NULL AND status IN ('FINISHED', 'CANCELLED') LIMIT 1
            """, new MapSqlParameterSource("f", fixture).addValue("id", saved.getId()), String.class)
            .stream().findFirst().orElse(null);
        if (finalStatus != null) {
            throw ApiException.conflict("MATCH_ALREADY_FINAL",
                "This match is already " + finalStatus + "; predictions are no longer accepted for it");
        }
        return saved;
    }

    /** {@code externalMatchId} names one game: a payload with other teams for it is an agent mistake, not an update. */
    private static void checkSameTeams(Match match, String home, String away) {
        Map<String, String> diff = new LinkedHashMap<>();
        if (!PredictionValidator.teamKey(match.getHomeTeam()).equals(PredictionValidator.teamKey(home))) {
            diff.put("match.homeTeam", "stored '" + match.getHomeTeam() + "', sent '" + home + "'");
        }
        if (!PredictionValidator.teamKey(match.getAwayTeam()).equals(PredictionValidator.teamKey(away))) {
            diff.put("match.awayTeam", "stored '" + match.getAwayTeam() + "', sent '" + away + "'");
        }
        if (!diff.isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, "MATCH_MISMATCH",
                "externalMatchId " + match.getExternalMatchId() + " is already a match between other teams", diff);
        }
    }

    /** Kick-off moves go to the match's result history, so a reschedule is visible on the match page. */
    private void recordKickOffMove(Match match, Instant newStart, String newStatus) {
        jdbc.update("""
            INSERT INTO match_result_history (match_id, previous_result, new_result, change_source)
            VALUES (:match, CAST(:before AS jsonb), CAST(:after AS jsonb), 'PROVIDER')
            """, new MapSqlParameterSource().addValue("match", match.getId())
            .addValue("before", json.createObjectNode().put("startTime", match.getStartTime().toString())
                .put("status", match.getStatus()).toString())
            .addValue("after", json.createObjectNode().put("startTime", newStart.toString())
                .put("status", newStatus).toString()));
    }

    /**
     * A LIVE screen shows the minute, not the kick-off.
     * ponytail: assumes a 15-minute half-time and no stoppage time; good to a few minutes, enough to find the match.
     */
    static Instant estimatedKickOff(Integer matchMinute, Instant predictedAt) {
        if (matchMinute == null) return predictedAt;
        int elapsed = matchMinute + (matchMinute > 45 ? HALF_TIME_BREAK_MINUTES : 0);
        return predictedAt.minus(Duration.ofMinutes(elapsed)).truncatedTo(ChronoUnit.MINUTES);
    }

    /**
     * The match this provider already has for these teams around that kick-off; otherwise a stable id for a new one.
     * Same teams on the same UTC day give the same id, so concurrent first screenshots end up on one match.
     */
    private String externalIdByTeams(UUID providerId, String home, String away, Instant start) {
        String homeKey = PredictionValidator.teamKey(home);
        String awayKey = PredictionValidator.teamKey(away);
        // Team names are compared by teamKey in Java; the time window keeps the candidate list small.
        List<Map<String, Object>> near = jdbc.queryForList("""
            SELECT external_match_id, home_team, away_team FROM matches
            WHERE provider_id = :provider AND start_time BETWEEN :from AND :to
            ORDER BY abs(extract(epoch FROM start_time - :start))
            """, new MapSqlParameterSource().addValue("provider", providerId)
            .addValue("from", start.minus(SAME_MATCH_WINDOW).atOffset(ZoneOffset.UTC))
            .addValue("to", start.plus(SAME_MATCH_WINDOW).atOffset(ZoneOffset.UTC))
            .addValue("start", start.atOffset(ZoneOffset.UTC)));
        for (Map<String, Object> row : near) {
            if (homeKey.equals(PredictionValidator.teamKey((String) row.get("home_team")))
                && awayKey.equals(PredictionValidator.teamKey((String) row.get("away_team")))) {
                return (String) row.get("external_match_id");
            }
        }
        String key = homeKey + "|" + awayKey + "|" + LocalDate.ofInstant(start, ZoneOffset.UTC);
        return "auto-" + sha256Hex(key.getBytes(StandardCharsets.UTF_8)).substring(0, 24);
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

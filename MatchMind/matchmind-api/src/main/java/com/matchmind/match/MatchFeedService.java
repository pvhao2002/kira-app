package com.matchmind.match;

import com.matchmind.external.ExternalDtos.FeedLive;
import com.matchmind.external.ExternalDtos.FeedMatch;
import com.matchmind.external.ExternalDtos.FeedOdds;
import com.matchmind.external.ExternalDtos.FeedRejection;
import com.matchmind.external.ExternalDtos.MatchFeedRequest;
import com.matchmind.external.ExternalDtos.MatchFeedResponse;
import com.matchmind.external.ExternalDtos.MatchInfo;
import com.matchmind.external.ExternalDtos.Pair;
import com.matchmind.prediction.PredictionValidator;
import com.matchmind.provider.ProviderService;
import com.matchmind.shared.ApiException;
import com.matchmind.shared.TextRules;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The odds feed (POST /api/v1/external/matches): upserts each match of the caller through {@link MatchUpsertService},
 * appends an odds snapshot per market only when the line or a price moved, and replaces a LIVE match's latest stats. Every match has its own transaction,
 * so a rejected match (bad odds, other teams for a known id, already final) leaves the rest of the batch stored.
 */
@Service
@RequiredArgsConstructor
public class MatchFeedService {
    private final MatchUpsertService matchUpsert;
    private final ProviderService providers;
    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate tx;

    private record Stored(boolean created, int oddsAdded, boolean liveUpdated) {
    }

    public MatchFeedResponse ingest(UUID providerId, String providerCode, MatchFeedRequest r) {
        int created = 0, updated = 0, oddsAdded = 0, liveUpdated = 0;
        List<FeedRejection> rejected = new ArrayList<>();
        for (int i = 0; i < r.matches().size(); i++) {
            FeedMatch m = r.matches().get(i);
            try {
                validate(m);
                Stored s = tx.execute(status -> store(providerId, providerCode, m));
                if (s.created()) created++;
                else updated++;
                oddsAdded += s.oddsAdded();
                if (s.liveUpdated()) liveUpdated++;
            } catch (ApiException e) {
                rejected.add(new FeedRejection(i, m.externalMatchId(), e.getCode(), e.getMessage(), e.getFieldErrors()));
            } catch (DataIntegrityViolationException e) { // a concurrent batch, or a database rule Java did not check
                rejected.add(new FeedRejection(i, m.externalMatchId(), "CONFLICT", "The match could not be stored", Map.of()));
            }
        }
        return new MatchFeedResponse(r.matches().size(), created, updated, oddsAdded, liveUpdated, rejected);
    }

    private Stored store(UUID providerId, String providerCode, FeedMatch m) {
        providers.ensureExists(providerId, providerCode);
        boolean existed = Boolean.TRUE.equals(jdbc.queryForObject("""
            SELECT EXISTS (SELECT 1 FROM matches WHERE provider_id = :provider AND external_match_id = :ext)
            """, new MapSqlParameterSource("provider", providerId).addValue("ext", m.externalMatchId()), Boolean.class));
        if (!existed && m.oddsOrEmpty().isEmpty()) { // only matches with odds enter MatchMind
            throw ApiException.badRequest("ODDS_REQUIRED", "A new match must be sent with its odds");
        }
        boolean live = "LIVE".equals(m.status());
        Match match = matchUpsert.upsert(providerId,
            new MatchInfo(m.externalMatchId(), m.league(), m.homeTeam(), m.awayTeam(), m.startTime(), m.status()),
            live ? "LIVE" : "PRE_MATCH", null, Instant.now());
        int added = 0;
        for (FeedOdds o : m.oddsOrEmpty()) added += appendIfMoved(match.getId(), live ? "LIVE" : "PRE_MATCH", o);
        if (m.live() != null) saveLive(match.getId(), m.live());
        if (m.leagueLogo() != null || m.homeLogo() != null || m.awayLogo() != null) {
            jdbc.update("""
                UPDATE matches SET league_logo = COALESCE(:league, league_logo), home_logo = COALESCE(:home, home_logo),
                       away_logo = COALESCE(:away, away_logo)
                WHERE id = :id""", new MapSqlParameterSource("id", match.getId()).addValue("league", m.leagueLogo())
                .addValue("home", m.homeLogo()).addValue("away", m.awayLogo()));
        }
        return new Stored(!existed, added, m.live() != null);
    }

    /** The upsert locked the match row, so two batches for one match cannot both add the same snapshot. */
    private int appendIfMoved(UUID matchId, String stage, FeedOdds o) {
        return jdbc.update("""
            INSERT INTO match_odds (match_id, market, odds_stage, line, home_odds, draw_odds, away_odds, over_odds, under_odds)
            SELECT :match, :market, :stage, :line, :home, :draw, :away, :over, :under
            WHERE NOT EXISTS (
                SELECT 1 FROM (SELECT * FROM match_odds WHERE match_id = :match AND market = :market
                               ORDER BY received_at DESC, id DESC LIMIT 1) latest
                WHERE latest.line IS NOT DISTINCT FROM CAST(:line AS NUMERIC)
                  AND latest.home_odds IS NOT DISTINCT FROM CAST(:home AS NUMERIC)
                  AND latest.draw_odds IS NOT DISTINCT FROM CAST(:draw AS NUMERIC)
                  AND latest.away_odds IS NOT DISTINCT FROM CAST(:away AS NUMERIC)
                  AND latest.over_odds IS NOT DISTINCT FROM CAST(:over AS NUMERIC)
                  AND latest.under_odds IS NOT DISTINCT FROM CAST(:under AS NUMERIC))
            """, new MapSqlParameterSource("match", matchId).addValue("market", o.market()).addValue("stage", stage)
            .addValue("line", o.line()).addValue("home", o.homeOdds()).addValue("draw", o.drawOdds())
            .addValue("away", o.awayOdds()).addValue("over", o.overOdds()).addValue("under", o.underOdds()));
    }

    private void saveLive(UUID matchId, FeedLive l) {
        MapSqlParameterSource p = new MapSqlParameterSource("match", matchId).addValue("minute", l.minute())
            .addValue("ph", l.possession() == null ? null : l.possession().home())
            .addValue("pa", l.possession() == null ? null : l.possession().away());
        pair(p, "score", l.score());
        pair(p, "shots", l.shots());
        pair(p, "sot", l.shotsOnTarget());
        pair(p, "corners", l.corners());
        pair(p, "yellow", l.yellowCards());
        pair(p, "red", l.redCards());
        jdbc.update("""
            INSERT INTO match_live_stats (match_id, match_minute, home_score, away_score, possession_home, possession_away,
                shots_home, shots_away, shots_on_target_home, shots_on_target_away, corners_home, corners_away,
                yellow_cards_home, yellow_cards_away, red_cards_home, red_cards_away, updated_at)
            VALUES (:match, :minute, :scoreH, :scoreA, :ph, :pa, :shotsH, :shotsA, :sotH, :sotA, :cornersH, :cornersA,
                :yellowH, :yellowA, :redH, :redA, now())
            ON CONFLICT (match_id) DO UPDATE SET match_minute = EXCLUDED.match_minute, home_score = EXCLUDED.home_score,
                away_score = EXCLUDED.away_score, possession_home = EXCLUDED.possession_home,
                possession_away = EXCLUDED.possession_away, shots_home = EXCLUDED.shots_home,
                shots_away = EXCLUDED.shots_away, shots_on_target_home = EXCLUDED.shots_on_target_home,
                shots_on_target_away = EXCLUDED.shots_on_target_away, corners_home = EXCLUDED.corners_home,
                corners_away = EXCLUDED.corners_away, yellow_cards_home = EXCLUDED.yellow_cards_home,
                yellow_cards_away = EXCLUDED.yellow_cards_away, red_cards_home = EXCLUDED.red_cards_home,
                red_cards_away = EXCLUDED.red_cards_away, updated_at = now()
            """, p);
    }

    private static void pair(MapSqlParameterSource p, String name, Pair v) {
        p.addValue(name + "H", v == null ? null : v.home()).addValue(name + "A", v == null ? null : v.away());
    }

    /** Cross-field rules the annotations cannot express, with the same messages as a prediction's odds. */
    static void validate(FeedMatch m) {
        Map<String, String> errors = new LinkedHashMap<>();
        Map<String, String> text = new LinkedHashMap<>();
        text.put("league", m.league());
        text.put("homeTeam", m.homeTeam());
        text.put("awayTeam", m.awayTeam());
        text.forEach((field, value) -> {
            String problem = value == null ? null : TextRules.forbiddenCharacter(value);
            if (problem != null) errors.put(field, problem);
        });
        String home = TextRules.clean(m.homeTeam());
        String away = TextRules.clean(m.awayTeam());
        if (home.isEmpty()) errors.put("homeTeam", "must not be blank");
        if (away.isEmpty()) errors.put("awayTeam", "must not be blank");
        else if (!home.isEmpty() && PredictionValidator.teamKey(home).equals(PredictionValidator.teamKey(away))) {
            errors.put("awayTeam", "must differ from homeTeam");
        }
        if (m.live() != null && !"LIVE".equals(m.status())) errors.put("live", "only for a LIVE match");
        Map<String, String> logos = new LinkedHashMap<>();
        logos.put("leagueLogo", m.leagueLogo());
        logos.put("homeLogo", m.homeLogo());
        logos.put("awayLogo", m.awayLogo());
        logos.forEach((field, url) -> {
            if (url != null && !url.matches(FeedMatch.LOGO)) errors.put(field, "must be an https://imgN.aiscore.com/ image link");
        });
        Set<String> markets = new HashSet<>();
        for (int i = 0; i < m.oddsOrEmpty().size(); i++) {
            FeedOdds o = m.odds().get(i);
            String f = "odds[" + i + "].";
            if (!markets.add(o.market())) errors.put(f + "market", "only one item per market");
            PredictionValidator.validatePrices(o.market(), o.line(), o.homeOdds(), o.drawOdds(), o.awayOdds(),
                o.overOdds(), o.underOdds(), f, errors);
        }
        if (!errors.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Match payload is invalid", errors);
        }
    }
}

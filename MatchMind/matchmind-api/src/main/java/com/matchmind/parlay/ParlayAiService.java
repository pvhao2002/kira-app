package com.matchmind.parlay;

import com.matchmind.external.ExternalDtos.Pair;
import com.matchmind.external.ExternalDtos.ParlayLegInput;
import com.matchmind.external.ExternalDtos.ParlayLegsRequest;
import com.matchmind.external.ExternalDtos.ParlayLegsResponse;
import com.matchmind.match.Match;
import com.matchmind.match.MatchUpsertService;
import com.matchmind.provider.ProviderService;
import com.matchmind.settlement.SettlementEngine;
import com.matchmind.shared.ApiException;
import com.matchmind.shared.TimeRules;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * AI parlays: "Get prompt parlay" opens one for 3 hours, and an agent adds legs to it while it is open. Legs live in
 * parlay_ai_legs, never in predictions, so they stay out of every report.
 */
@Service
@RequiredArgsConstructor
public class ParlayAiService {
    private static final Set<String> LINE_MARKETS = Set.of("AH", "OU", "CORNER_AH", "CORNER_OU");

    private final NamedParameterJdbcTemplate db;
    private final MatchUpsertService matchUpsert;
    private final ProviderService providers;

    public record Opened(UUID id, Instant closesAt) {
    }

    /** A legs row as stored, to tell an identical retry from a different leg of the same group. */
    private record Stored(UUID id, String market, String pick, BigDecimal line, BigDecimal price) {
    }

    @Transactional
    public Opened create(UUID userId, BigDecimal stake) {
        return db.queryForObject("INSERT INTO parlays (user_id, stake, closes_at) VALUES (:user, :stake, now() + interval '3 hours') "
                + "RETURNING id, closes_at", new MapSqlParameterSource("user", userId).addValue("stake", stake),
            (rs, i) -> new Opened(rs.getObject(1, UUID.class), rs.getTimestamp(2).toInstant()));
    }

    @Transactional
    public ParlayLegsResponse addLegs(UUID providerId, String providerCode, ParlayLegsRequest r) {
        // Locks the parlay, so two posts for one match cannot both pass the group check.
        Instant closesAt = db.query("SELECT closes_at FROM parlays WHERE id = :id FOR UPDATE", Map.of("id", r.parlayId()),
            rs -> {
                if (!rs.next()) throw ApiException.notFound("PARLAY_NOT_FOUND", "No such parlay");
                var t = rs.getTimestamp(1);
                return t == null ? null : t.toInstant();
            });
        Instant now = Instant.now();
        if (closesAt == null || now.isAfter(closesAt)) {
            throw ApiException.conflict("PARLAY_CLOSED", "This parlay takes no more legs: get a new parlay prompt");
        }
        validate(r, now);
        providers.ensureExists(providerId, providerCode);
        Match match = matchUpsert.upsert(providerId, r.match(), r.stage(), r.matchMinute(), now);
        boolean live = "LIVE".equals(r.stage());

        List<UUID> ids = new ArrayList<>();
        boolean allExisted = true;
        for (ParlayLegInput sent : r.legs()) {
            // Stored with 4 decimals: a converted price (1.333333) must compare equal to its stored self on a retry.
            ParlayLegInput leg = new ParlayLegInput(sent.market(), sent.pick(), sent.line(),
                sent.price().setScale(4, RoundingMode.HALF_UP),
                sent.probability() == null ? null : sent.probability().setScale(4, RoundingMode.HALF_UP), sent.reasoning());
            Stored existing = existing(r.parlayId(), match.getId(), group(leg.market()));
            if (existing != null) {
                if (!same(existing, leg)) {
                    throw ApiException.conflict("LEG_EXISTS",
                        "This parlay already has a " + group(leg.market()).toLowerCase() + " leg for this match");
                }
                ids.add(existing.id());
                continue;
            }
            allExisted = false;
            String basis = live && leg.market().endsWith("AH") ? "REMAINING_MATCH" : "FULL_MATCH";
            var params = new MapSqlParameterSource().addValue("parlay", r.parlayId()).addValue("match", match.getId())
                .addValue("market", leg.market()).addValue("pick", leg.pick()).addValue("line", leg.line())
                .addValue("price", leg.price()).addValue("stage", r.stage()).addValue("basis", basis)
                .addValue("minute", live ? r.matchMinute() : null)
                .addValue("sh", live ? home(r.currentScore()) : null).addValue("sa", live ? away(r.currentScore()) : null)
                .addValue("ch", live ? home(r.currentCorners()) : null).addValue("ca", live ? away(r.currentCorners()) : null)
                .addValue("probability", leg.probability()).addValue("reasoning", leg.reasoning());
            ids.add(db.queryForObject("""
                INSERT INTO parlay_ai_legs (parlay_id, match_id, market, pick, line, price, stage, settlement_basis,
                    match_minute, score_at_capture_home, score_at_capture_away, corners_at_capture_home,
                    corners_at_capture_away, probability, reasoning)
                VALUES (:parlay, :match, :market, :pick, :line, :price, :stage, :basis, :minute, :sh, :sa, :ch, :ca,
                    :probability, :reasoning)
                RETURNING id""", params, UUID.class));
        }
        BigDecimal totalOdds = db.queryForList("SELECT price FROM parlay_ai_legs WHERE parlay_id = :id",
                Map.of("id", r.parlayId()), BigDecimal.class).stream()
            .reduce(BigDecimal.ONE, BigDecimal::multiply).setScale(4, RoundingMode.HALF_UP);
        return new ParlayLegsResponse(r.parlayId(), match.getId(), match.getExternalMatchId(), ids, totalOdds, closesAt, allExisted);
    }

    static String group(String market) {
        return market.startsWith("CORNER_") ? "CORNER" : "GOAL";
    }

    /** Cross-field rules Bean Validation cannot express; all problems are reported together. */
    private static void validate(ParlayLegsRequest r, Instant now) {
        Map<String, String> errors = new LinkedHashMap<>();
        boolean live = "LIVE".equals(r.stage());
        Instant start = r.match().startTime();
        TimeRules.checkKickOff(start, "match.startTime", now, errors);
        // A pre-match price taken after kick-off would be settled on goals scored before the leg was placed.
        if (!live && start != null && now.isAfter(start) && !errors.containsKey("match.startTime")) {
            errors.put("match.startTime", "a PRE_MATCH leg must be sent before kick-off; send a LIVE leg instead");
        }
        if (live && r.matchMinute() == null) errors.put("matchMinute", "required for LIVE");
        if (live && r.currentScore() == null) errors.put("currentScore", "required for LIVE");
        Set<String> groups = new HashSet<>();
        for (int i = 0; i < r.legs().size(); i++) {
            ParlayLegInput leg = r.legs().get(i);
            String f = "legs[" + i + "].";
            try {
                SettlementEngine.validatePick(leg.market(), leg.pick());
            } catch (IllegalArgumentException e) {
                errors.put(f + "pick", "not a valid pick for " + leg.market());
            }
            if (LINE_MARKETS.contains(leg.market())) {
                if (leg.line() == null) errors.put(f + "line", "required for " + leg.market());
                else if (!SettlementEngine.isValidLine(leg.line())) errors.put(f + "line", "must be a multiple of 0.25");
                else if (leg.market().endsWith("OU") && leg.line().signum() < 0) errors.put(f + "line", "a total is never negative");
            } else if (leg.line() != null) {
                errors.put(f + "line", "not allowed for " + leg.market());
            }
            if (live && "CORNER_AH".equals(leg.market()) && r.currentCorners() == null) {
                errors.put("currentCorners", "required for a LIVE CORNER_AH leg");
            }
            if (!groups.add(group(leg.market()))) errors.put(f + "market", "one goal leg and one corner leg per match at most");
        }
        if (!errors.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Parlay legs are invalid", errors);
        }
    }

    private Stored existing(UUID parlayId, UUID matchId, String group) {
        // The same game under another provider's match row (one fixture) counts as the same match.
        return db.query("""
                SELECT l.id, l.market, l.pick, l.line, l.price FROM parlay_ai_legs l JOIN matches m ON m.id = l.match_id
                WHERE l.parlay_id = :p AND l.market_group = :g
                  AND coalesce(m.fixture_id, m.id) = (SELECT coalesce(fixture_id, id) FROM matches WHERE id = :m)""",
            Map.of("p", parlayId, "m", matchId, "g", group),
            (rs, i) -> new Stored(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getBigDecimal(4),
                rs.getBigDecimal(5))).stream().findFirst().orElse(null);
    }

    private static boolean same(Stored s, ParlayLegInput leg) {
        return s.market().equals(leg.market()) && s.pick().equals(leg.pick()) && s.price().compareTo(leg.price()) == 0
            && (s.line() == null ? leg.line() == null : leg.line() != null && s.line().compareTo(leg.line()) == 0);
    }

    private static Integer home(Pair p) {
        return p == null ? null : p.home();
    }

    private static Integer away(Pair p) {
        return p == null ? null : p.away();
    }
}

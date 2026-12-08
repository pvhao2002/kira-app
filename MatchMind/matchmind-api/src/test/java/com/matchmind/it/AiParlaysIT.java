package com.matchmind.it;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

class AiParlaysIT extends IntegrationTestBase {
    private static final String LEG = "INSERT INTO parlay_ai_legs (parlay_id, match_id, market, pick, line, price, stage, "
        + "settlement_basis, score_at_capture_home, score_at_capture_away) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
    /** Kick-off long past, so results can be posted and the SETTLE feed lists the match: used for LIVE legs. */
    private static final String KICK_OFF = "2026-11-10T19:45:00Z";
    /** LIVE fields of a leg body at 0-0. */
    static final String LIVE_0_0 = "\"matchMinute\": 30, \"currentScore\": {\"home\": 0, \"away\": 0}";

    private static String suffix() {
        return UUID.randomUUID().toString().substring(0, 8);
    }

    /** A match of a fresh provider and an open AI parlay of the admin, both inserted directly. */
    private UUID[] parlayAndMatch() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        external(in.provider(), "predictions", Payloads.livePrediction("e-" + s, "m-" + s, in.modelName()));
        UUID match = db.queryForObject("SELECT id FROM matches WHERE external_match_id = ?", UUID.class, "m-" + s);
        UUID parlay = db.queryForObject("INSERT INTO parlays (user_id, closes_at) SELECT id, now() + interval '3 hours' "
            + "FROM users WHERE username = ? RETURNING id", UUID.class, ADMIN);
        return new UUID[]{parlay, match};
    }

    private JsonNode createAi(Object body) throws Exception {
        MvcResult res = mvc.perform(asAdmin(post("/api/v1/parlays/ai")).contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(body))).andReturn();
        assertThat(res.getResponse().getStatus()).as(res.getResponse().getContentAsString()).isEqualTo(201);
        return read(res);
    }

    /**
     * One legs body: {@code extra} is spliced in after "stage" (LIVE fields), {@code legs} is the legs JSON array. A
     * PRE_MATCH leg is for a match kicking off tomorrow, a LIVE one for {@link #KICK_OFF}.
     */
    static String legs(String parlayId, String externalMatchId, String away, String stage, String extra, String legs) {
        String kickOff = "LIVE".equals(stage) ? KICK_OFF
            : Instant.now().plus(Duration.ofDays(1)).truncatedTo(java.time.temporal.ChronoUnit.HOURS).toString();
        return legsAt(parlayId, externalMatchId, away, kickOff, stage, extra, legs);
    }

    static String legsAt(String parlayId, String externalMatchId, String away, String kickOff, String stage, String extra,
                         String legs) {
        return """
            {"parlayId": "%s",
             "match": {"externalMatchId": "%s", "league": "Premier League", "homeTeam": "Arsenal", "awayTeam": "%s",
                       "startTime": "%s", "status": "%s"},
             "stage": "%s"%s,
             "legs": %s}
            """.formatted(parlayId, externalMatchId, away, kickOff, "LIVE".equals(stage) ? "LIVE" : "SCHEDULED", stage,
            extra == null ? "" : ", " + extra, legs);
    }

    private MvcResult postLegs(Integration in, String body) throws Exception {
        return external(in.provider(), "parlays/legs", body);
    }

    private static int status(MvcResult res) {
        return res.getResponse().getStatus();
    }

    private String code(MvcResult res) throws Exception {
        return read(res).path("code").asText();
    }

    @Test
    void schemaRejectsABadLegAndASecondGoalLegForTheSameMatch() throws Exception {
        UUID[] pm = parlayAndMatch();
        UUID p = pm[0], m = pm[1];
        db.update(LEG, p, m, "OU", "OVER", 2.5, 1.45, "PRE_MATCH", "FULL_MATCH", null, null);

        UUID[] other = parlayAndMatch();
        assertThatThrownBy(() -> db.update(LEG, other[0], other[1], "OU", "OVER", 2.5, 1.29, "PRE_MATCH", "FULL_MATCH", null, null))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> db.update(LEG, other[0], other[1], "BTTS", "HOME", null, 1.5, "PRE_MATCH", "FULL_MATCH", null, null))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> db.update(LEG, other[0], other[1], "DC", "1X", 0.5, 1.5, "PRE_MATCH", "FULL_MATCH", null, null))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> db.update(LEG, other[0], other[1], "AH", "HOME", -0.5, 1.9, "LIVE", "REMAINING_MATCH", null, null))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> db.update(LEG, other[0], other[1], "OU", "OVER", 2.5, 1.9, "LIVE", "REMAINING_MATCH", 1, 0))
            .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> db.update(LEG, p, m, "BTTS", "YES", null, 1.6, "PRE_MATCH", "FULL_MATCH", null, null))
            .isInstanceOf(DataIntegrityViolationException.class);              // a second GOAL leg for that match
        db.update(LEG, p, m, "CORNER_OU", "OVER", 8.5, 1.35, "PRE_MATCH", "FULL_MATCH", null, null);
        assertThat(db.queryForObject("SELECT count(*) FROM parlay_ai_legs WHERE parlay_id = ?", Integer.class, p)).isEqualTo(2);
    }

    @Test
    void getPromptParlayOpensAThreeHourParlayAndRendersItsId() throws Exception {
        JsonNode created = createAi(Map.of("stake", 50));
        String id = created.get("id").asText();
        assertThat(Duration.between(Instant.now(), Instant.parse(created.get("closesAt").asText())).toMinutes())
            .isBetween(178L, 181L);
        assertThat(created.get("prompt").asText()).contains("\"parlayId\": \"" + id + "\"", "/api/v1/external/parlays/legs", "1.30")
            .doesNotContain("{{PARLAY_ID}}", "{{MATCHMIND_SHEET_URL}}", "{{PROMPT_VERSION}}", "{{API_BASE_URL}}", EXTERNAL_KEY);
        assertThat(db.queryForObject("SELECT stake FROM parlays WHERE id = ?::uuid", java.math.BigDecimal.class, id))
            .isEqualByComparingTo("50");
        assertThat(createAi(Map.of()).get("id").asText()).isNotEqualTo(id);                     // stake is optional
    }

    @Test
    void legsJoinTheParlayAndRetriesAreIdempotent() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        String body = legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null, """
            [{"market": "OU", "pick": "OVER", "line": 2.5, "price": 1.45, "probability": 0.74, "reasoning": "both attack"},
             {"market": "CORNER_OU", "pick": "OVER", "line": 8.5, "price": 1.35}]""");
        MvcResult first = postLegs(in, body);
        assertThat(status(first)).as(first.getResponse().getContentAsString()).isEqualTo(201);
        JsonNode ids = read(first).get("legIds");
        assertThat(ids).hasSize(2);
        assertThat(read(first).get("totalOdds").decimalValue()).isEqualByComparingTo("1.9575");     // 1.45 x 1.35

        MvcResult again = postLegs(in, body);
        assertThat(status(again)).isEqualTo(200);
        assertThat(read(again).get("legIds")).isEqualTo(ids);

        MvcResult other = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null,
            "[{\"market\": \"BTTS\", \"pick\": \"YES\", \"price\": 1.60}]"));
        assertThat(status(other)).isEqualTo(409);
        assertThat(code(other)).isEqualTo("LEG_EXISTS");

        MvcResult twoGoal = postLegs(in, legs(parlay, "n-" + s, "Spurs " + s, "PRE_MATCH", null,
            "[{\"market\": \"BTTS\", \"pick\": \"YES\", \"price\": 1.60}, {\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]"));
        assertThat(status(twoGoal)).isEqualTo(400);
        assertThat(db.queryForObject("SELECT count(*) FROM parlay_ai_legs WHERE parlay_id = ?::uuid", Integer.class, parlay))
            .isEqualTo(2);
    }

    @Test
    void priceFloorIsInclusive() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        MvcResult low = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null,
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.29}]"));
        assertThat(status(low)).isEqualTo(400);
        assertThat(code(low)).isEqualTo("VALIDATION_ERROR");
        MvcResult floor = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null,
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]"));
        assertThat(status(floor)).as(floor.getResponse().getContentAsString()).isEqualTo(201);
    }

    @Test
    void badPicksAndLinesAreRefused() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        for (String leg : List.of(
            "{\"market\": \"BTTS\", \"pick\": \"HOME\", \"price\": 1.5}",
            "{\"market\": \"DC\", \"pick\": \"1X\", \"line\": 0.5, \"price\": 1.5}",
            "{\"market\": \"OU\", \"pick\": \"OVER\", \"price\": 1.5}",
            "{\"market\": \"AH\", \"pick\": \"HOME\", \"line\": 0.3, \"price\": 1.5}")) {
            MvcResult res = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null, "[" + leg + "]"));
            assertThat(status(res)).as(leg).isEqualTo(400);
        }
    }

    @Test
    void closedParlayRefusesLegs() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        db.update("UPDATE parlays SET closes_at = now() - interval '1 minute' WHERE id = ?::uuid", parlay);
        String leg = "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]";
        MvcResult closed = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null, leg));
        assertThat(status(closed)).isEqualTo(409);
        assertThat(code(closed)).isEqualTo("PARLAY_CLOSED");

        UUID manual = db.queryForObject("INSERT INTO parlays (user_id) SELECT id FROM users WHERE username = ? RETURNING id",
            UUID.class, ADMIN);
        MvcResult hand = postLegs(in, legs(manual.toString(), "m-" + s, "Chelsea " + s, "PRE_MATCH", null, leg));
        assertThat(status(hand)).isEqualTo(409);
        assertThat(code(hand)).isEqualTo("PARLAY_CLOSED");

        MvcResult none = postLegs(in, legs(UUID.randomUUID().toString(), "m-" + s, "Chelsea " + s, "PRE_MATCH", null, leg));
        assertThat(status(none)).isEqualTo(404);
        assertThat(code(none)).isEqualTo("PARLAY_NOT_FOUND");
        assertThat(db.queryForObject("SELECT count(*) FROM matches WHERE external_match_id = ?", Integer.class, "m-" + s))
            .isZero();                                                         // a refused leg creates no match
    }

    @Test
    void liveAhNeedsTheCaptureScoreAndSettlesOnTheRemainingMatch() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        String ah = "[{\"market\": \"AH\", \"pick\": \"HOME\", \"line\": -0.5, \"price\": 1.40}]";
        MvcResult missing = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "LIVE", "\"matchMinute\": 60", ah));
        assertThat(status(missing)).isEqualTo(400);

        MvcResult ok = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "LIVE",
            "\"matchMinute\": 60, \"currentScore\": {\"home\": 1, \"away\": 0}", ah));
        assertThat(status(ok)).as(ok.getResponse().getContentAsString()).isEqualTo(201);
        MvcResult ou = postLegs(in, legs(parlay, "n-" + s, "Spurs " + s, "LIVE",
            "\"matchMinute\": 60, \"currentScore\": {\"home\": 1, \"away\": 0}",
            "[{\"market\": \"OU\", \"pick\": \"OVER\", \"line\": 1.5, \"price\": 1.30}]"));
        assertThat(status(ou)).isEqualTo(201);
        assertThat(db.queryForList("SELECT market || ':' || settlement_basis FROM parlay_ai_legs WHERE parlay_id = ?::uuid "
            + "ORDER BY market", String.class, parlay)).containsExactly("AH:REMAINING_MATCH", "OU:FULL_MATCH");
    }

    @Test
    void finalMatchIsRefused() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        external(in.provider(), "predictions", Payloads.livePrediction("e-" + s, "m-" + s, in.modelName()));
        external(in.provider(), "matches/results", Payloads.result("m-" + s, "FINISHED", "{\"home\":2,\"away\":1}", null,
            "2026-11-10T21:40:00Z"));
        String parlay = createAi(Map.of()).get("id").asText();
        String away = db.queryForObject("SELECT away_team FROM matches WHERE external_match_id = ?", String.class, "m-" + s);
        MvcResult res = postLegs(in, legs(parlay, "m-" + s, away, "LIVE",
            "\"matchMinute\": 60, \"currentScore\": {\"home\": 1, \"away\": 0}",
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]"));
        assertThat(status(res)).isEqualTo(409);
        assertThat(code(res)).isEqualTo("MATCH_ALREADY_FINAL");
    }

    @Test
    void unknownFieldAndMissingScopeAreRefused() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        String leg = "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30, \"edge\": 0.1}]";
        MvcResult unknown = postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null, leg));
        assertThat(status(unknown)).isEqualTo(400);
        assertThat(code(unknown)).isEqualTo("UNKNOWN_FIELD");

        String code = "k" + s;
        JsonNode provider = adminPost("/api/v1/providers", Map.of("code", code, "name", "Scope test " + code));
        String key = adminPost("/api/v1/providers/" + provider.get("id").asText() + "/keys",
            Map.of("label", "agent", "scopes", List.of("SETTLE_REQUEST"))).get("apiKey").asText();
        MvcResult scoped = externalWith(Map.of("X-Api-Key", key), "parlays/legs", legs(parlay, "m-" + s, "Chelsea " + s,
            "PRE_MATCH", null, "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]"));
        assertThat(status(scoped)).isEqualTo(403);
        assertThat(code(scoped)).isEqualTo("SCOPE_REQUIRED");
    }

    private JsonNode parlayView(String id) throws Exception {
        for (JsonNode p : adminGet("/api/v1/parlays?size=100").get("data")) if (p.get("id").asText().equals(id)) return p;
        throw new AssertionError("parlay " + id + " not listed");
    }

    private void result(Integration in, String externalMatchId, String score) throws Exception {
        MvcResult res = external(in.provider(), "matches/results", Payloads.result(externalMatchId, "FINISHED", score, null,
            "2026-11-10T21:40:00Z"));
        assertThat(status(res)).as(res.getResponse().getContentAsString()).isEqualTo(200);
    }

    @Test
    void aiParlaySettlesFromMatchResults() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of("stake", 100)).get("id").asText();
        assertThat(status(postLegs(in, legs(parlay, "a-" + s, "Chelsea " + s, "LIVE", LIVE_0_0,
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30, \"probability\": 0.8}]")))).isEqualTo(201);
        assertThat(status(postLegs(in, legs(parlay, "b-" + s, "Spurs " + s, "LIVE", LIVE_0_0,
            "[{\"market\": \"BTTS\", \"pick\": \"YES\", \"price\": 1.60}]")))).isEqualTo(201);

        JsonNode view = parlayView(parlay);
        assertThat(view.get("result").asText()).isEqualTo("PENDING");
        assertThat(view.get("open").asBoolean()).isTrue();
        assertThat(view.get("closesAt").isNull()).isFalse();
        assertThat(view.get("legs")).hasSize(2);
        JsonNode leg = view.get("legs").get(0);
        assertThat(leg.get("kind").asText()).isEqualTo("AI");
        assertThat(leg.get("pickId").isNull()).isTrue();
        assertThat(leg.get("legId").isNull()).isFalse();

        result(in, "a-" + s, "{\"home\":1,\"away\":1}");
        result(in, "b-" + s, "{\"home\":2,\"away\":1}");
        view = parlayView(parlay);
        assertThat(view.get("result").asText()).isEqualTo("PENDING");       // still open: more legs may come
        assertThat(view.get("payout").isNull()).isTrue();
        db.update("UPDATE parlays SET closes_at = now() - interval '1 minute' WHERE id = ?::uuid", parlay);
        view = parlayView(parlay);
        assertThat(view.get("result").asText()).isEqualTo("WIN");
        assertThat(view.get("totalOdds").decimalValue()).isEqualByComparingTo("2.08");
        assertThat(view.get("payout").decimalValue()).isEqualByComparingTo("208");
    }

    @Test
    void liveAhLegLosesOnTheRemainingMatch() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        assertThat(status(postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "LIVE",
            "\"matchMinute\": 60, \"currentScore\": {\"home\": 1, \"away\": 0}",
            "[{\"market\": \"AH\", \"pick\": \"HOME\", \"line\": -0.5, \"price\": 1.40}]")))).isEqualTo(201);
        result(in, "m-" + s, "{\"home\":2,\"away\":1}");                   // after capture 1-1: home -0.5 loses
        assertThat(parlayView(parlay).get("legs").get(0).get("result").asText()).isEqualTo("LOSS");
        assertThat(parlayView(parlay).get("legs").get(0).get("basis").asText()).isEqualTo("REMAINING_MATCH");
    }

    @Test
    void anAiParlayWithOneLegIsPendingWhileOpenAndVoidOnceClosed() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of("stake", 40)).get("id").asText();
        assertThat(status(postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null,
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]")))).isEqualTo(201);
        assertThat(parlayView(parlay).get("result").asText()).isEqualTo("PENDING");
        db.update("UPDATE parlays SET closes_at = now() - interval '1 minute' WHERE id = ?::uuid", parlay);
        JsonNode view = parlayView(parlay);
        assertThat(view.get("open").asBoolean()).isFalse();
        assertThat(view.get("result").asText()).isEqualTo("VOID");
        assertThat(view.get("payout").decimalValue()).isEqualByComparingTo("40");
        assertThat(view.get("profit").decimalValue()).isEqualByComparingTo("0");
    }

    /** Every prediction statistic a provider can be filtered by, plus the global TRACK RECORD in the prediction prompt. */
    private List<JsonNode> statistics(UUID providerId) throws Exception {
        List<JsonNode> out = new java.util.ArrayList<>();
        for (String path : List.of("/api/v1/dashboard", "/api/v1/predictions", "/api/v1/reports/model-performance",
            "/api/v1/reports/breakdown", "/api/v1/reports/market-performance", "/api/v1/reports/prediction-history",
            "/api/v1/reports/type-comparison", "/api/v1/reports/calibration", "/api/v1/reports/prompt-tuning")) {
            out.add(adminGet(path + "?providerId=" + providerId));
        }
        String predictionPrompt = db.queryForObject("SELECT id::text FROM prompt_templates WHERE template_type = 'AI_PREDICTION' "
            + "ORDER BY created_at LIMIT 1", String.class);
        out.add(adminGet("/api/v1/prompts/" + predictionPrompt + "/for-agent"));
        return out;
    }

    @Test
    void aiLegsNeverReachPredictionStatistics() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        external(in.provider(), "predictions", Payloads.livePrediction("e-" + s, "m-" + s, in.modelName()));
        UUID provider = providerId(in);
        String away = db.queryForObject("SELECT away_team FROM matches WHERE external_match_id = ?", String.class, "m-" + s);
        List<JsonNode> before = statistics(provider);

        String parlay = createAi(Map.of("stake", 10)).get("id").asText();
        // A leg on the predicted match (left unsettled: its result would settle the prediction's picks) and a settled
        // parlay-only match.
        assertThat(status(postLegs(in, legs(parlay, "m-" + s, away, "LIVE",
            "\"matchMinute\": 60, \"currentScore\": {\"home\": 1, \"away\": 0}",
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]")))).isEqualTo(201);
        assertThat(status(postLegs(in, legs(parlay, "x-" + s, "Spurs " + s, "LIVE", LIVE_0_0,
            "[{\"market\": \"BTTS\", \"pick\": \"NO\", \"price\": 1.70}]")))).isEqualTo(201);
        result(in, "x-" + s, "{\"home\":1,\"away\":0}");

        assertThat(statistics(provider)).isEqualTo(before);
    }

    @Test
    void aPreMatchLegAfterKickOffIsRefused() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        String leg = "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]";
        MvcResult late = postLegs(in, legsAt(parlay, "m-" + s, "Chelsea " + s, KICK_OFF, "PRE_MATCH", null, leg));
        assertThat(status(late)).isEqualTo(400);
        assertThat(read(late).get("fieldErrors").has("match.startTime")).isTrue();
        MvcResult ancient = postLegs(in, legsAt(parlay, "n-" + s, "Spurs " + s, "1990-01-01T00:00:00Z", "LIVE", LIVE_0_0, leg));
        assertThat(status(ancient)).isEqualTo(400);
    }

    @Test
    void aRetryWithAnUnroundedPriceIsTheSameLeg() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        String body = legs(parlay, "m-" + s, "Chelsea " + s, "PRE_MATCH", null,
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.333333, \"probability\": 0.812345}]");
        assertThat(status(postLegs(in, body))).isEqualTo(201);
        MvcResult again = postLegs(in, body);
        assertThat(status(again)).as(again.getResponse().getContentAsString()).isEqualTo(200);
    }

    @Test
    void theSameGameUnderAnotherProviderTakesNoSecondGoalLeg() throws Exception {
        String s = suffix();
        Integration a = newIntegration("ai-parlay-model"), b = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        assertThat(status(postLegs(a, legs(parlay, "a-" + s, "Chelsea " + s, "LIVE", LIVE_0_0,
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]")))).isEqualTo(201);
        MvcResult second = postLegs(b, legs(parlay, "b-" + s, "Chelsea " + s, "LIVE", LIVE_0_0,
            "[{\"market\": \"BTTS\", \"pick\": \"NO\", \"price\": 1.50}]"));
        assertThat(status(second)).as(second.getResponse().getContentAsString()).isEqualTo(409);
        assertThat(code(second)).isEqualTo("LEG_EXISTS");
    }

    @Test
    void aLegOfAPostponedMatchStaysVoidWhenItIsRescheduled() throws Exception {
        String s = suffix();
        Integration in = newIntegration("ai-parlay-model");
        String parlay = createAi(Map.of()).get("id").asText();
        assertThat(status(postLegs(in, legs(parlay, "m-" + s, "Chelsea " + s, "LIVE", LIVE_0_0,
            "[{\"market\": \"DC\", \"pick\": \"1X\", \"price\": 1.30}]")))).isEqualTo(201);
        MvcResult postponed = external(in.provider(), "matches/results", Payloads.result("m-" + s, "POSTPONED", null, null,
            "2026-11-10T20:00:00Z"));
        assertThat(status(postponed)).as(postponed.getResponse().getContentAsString()).isEqualTo(200);
        assertThat(parlayView(parlay).get("legs").get(0).get("result").asText()).isEqualTo("VOID");

        // Rescheduled: a corner leg for the new date reopens the match; the old goal leg stays VOID.
        assertThat(status(postLegs(in, legsAt(parlay, "m-" + s, "Chelsea " + s, "2026-11-12T19:45:00Z", "LIVE", LIVE_0_0,
            "[{\"market\": \"CORNER_OU\", \"pick\": \"OVER\", \"line\": 7.5, \"price\": 1.40}]")))).isEqualTo(201);
        MvcResult finished = external(in.provider(), "matches/results", Payloads.result("m-" + s, "FINISHED",
            "{\"home\":0,\"away\":1}", "{\"home\":6,\"away\":4}", "2026-11-12T21:40:00Z"));
        assertThat(status(finished)).as(finished.getResponse().getContentAsString()).isEqualTo(200);
        JsonNode legs = parlayView(parlay).get("legs");
        assertThat(legs.findValuesAsText("market")).containsExactlyInAnyOrder("DC", "CORNER_OU");
        for (JsonNode l : legs) {
            assertThat(l.get("result").asText()).as(l.get("market").asText())
                .isEqualTo("DC".equals(l.get("market").asText()) ? "VOID" : "WIN");
        }
    }
}

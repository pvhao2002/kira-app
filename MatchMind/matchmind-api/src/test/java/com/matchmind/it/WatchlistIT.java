package com.matchmind.it;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

class WatchlistIT extends IntegrationTestBase {
    private static final String ODDS = "[{\"market\": \"1X2\", \"homeOdds\": 2.1, \"drawOdds\": 3.4, \"awayOdds\": 3.5}]";
    private final String s = UUID.randomUUID().toString().substring(0, 8);
    private final String league = "Watch League " + s;

    private static String at(Duration fromNow) {
        return Instant.now().plus(fromNow).truncatedTo(ChronoUnit.SECONDS).toString();
    }

    private String match(String id, String home, String league, String kickOff, String status) {
        return """
            {"externalMatchId": "aiscore:%s", "league": "%s", "homeTeam": "%s", "awayTeam": "Away %s",
             "startTime": "%s", "status": "%s", "odds": %s}""".formatted(id, league, home, id, kickOff, status, ODDS);
    }

    private MvcResult send(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(asAdmin(b).contentType(MediaType.APPLICATION_JSON)
            .content(body instanceof String str ? str : json.writeValueAsString(body))).andReturn();
    }

    private void ok(MvcResult res) throws Exception {
        assertThat(res.getResponse().getStatus()).as(res.getResponse().getContentAsString()).isEqualTo(200);
    }

    private UUID id(String ext) {
        return db.queryForObject("SELECT id FROM matches WHERE external_match_id = ?", UUID.class, "aiscore:" + ext);
    }

    /** "aiscore:<id> STAGE" for this test's matches only (the database is shared with other test classes). */
    private List<String> due(String agent) throws Exception {
        JsonNode list = read(mvc.perform(asAdmin(get("/api/v1/watchlist/due").param("provider", agent))).andReturn());
        List<String> out = new ArrayList<>();
        for (JsonNode m : list) {
            if (m.get("externalMatchId").asText().endsWith(s)) out.add(m.get("externalMatchId").asText() + " " + m.get("stage").asText());
        }
        return out;
    }

    private void predict(String agent, String ext, String kickOff) throws Exception {
        String body = """
            {"eventId": "e-%s-%s", "model": {"name": "m", "version": "1"},
             "match": {"externalMatchId": "aiscore:%s", "homeTeam": "Home %s", "awayTeam": "Away %s", "startTime": "%s"},
             "predictionType": "PRE_MATCH", "predictedAt": "%s",
             "odds": [{"ref": "x", "market": "1X2", "stage": "PRE_MATCH", "homeOdds": 2.1, "drawOdds": 3.4, "awayOdds": 3.5}],
             "picks": [{"oddsRef": "x", "market": "1X2", "pick": "HOME", "probability": 0.5, "rank": 1}],
             "correctScore": {"home": 1, "away": 0, "probability": 0.1}}
            """.formatted(agent, ext, ext, ext, ext, kickOff, at(Duration.ZERO));
        MvcResult res = mvc.perform(asAdmin(post("/api/v1/predictions/import")).param("provider", agent)
            .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn();
        assertThat(res.getResponse().getStatus()).as(res.getResponse().getContentAsString()).isEqualTo(201);
    }

    @Test
    void watchedLeaguesAndMatchesAreDueOncePerAgentAndStage() throws Exception {
        String soon = at(Duration.ofMinutes(10)), later = at(Duration.ofHours(3)), started = at(Duration.ofMinutes(-30));
        String a = "a" + s, b = "b" + s, c = "c" + s, d = "d" + s, e = "e" + s;
        ok(send(post("/api/v1/matches/feed"), "{\"matches\": [" + String.join(",",
            match(a, "Home " + a, league, soon, "SCHEDULED"),
            match(b, "Home " + b, league, soon, "SCHEDULED"),
            match(c, "Home " + c, league, later, "SCHEDULED"),
            match(d, "Home " + d, "Other " + s, soon, "SCHEDULED"),
            match(e, "Home " + e, league, started, "LIVE")) + "]}"));
        assertThat(due("agent-x")).isEmpty();

        ok(send(put("/api/v1/watchlist/leagues"), Map.of("league", league, "watched", true)));
        assertThat(due("agent-x")).containsExactly("aiscore:" + e + " LIVE", "aiscore:" + a + " PRE_MATCH", "aiscore:" + b + " PRE_MATCH");

        // A match overrides its league both ways; null follows the league again.
        ok(send(put("/api/v1/watchlist/matches/" + id(b)), Map.of("watched", false)));
        ok(send(put("/api/v1/watchlist/matches/" + id(d)), Map.of("watched", true)));
        assertThat(due("agent-x")).containsExactlyInAnyOrder("aiscore:" + e + " LIVE", "aiscore:" + a + " PRE_MATCH",
            "aiscore:" + d + " PRE_MATCH");
        ok(send(put("/api/v1/watchlist/matches/" + id(b)), "{\"watched\": null}"));
        assertThat(due("agent-x")).contains("aiscore:" + b + " PRE_MATCH");

        // Once agent-x has predicted a match before kick-off, it is no longer due for agent-x, still for agent-y.
        predict("agent-x", a, soon);
        assertThat(due("agent-x")).doesNotContain("aiscore:" + a + " PRE_MATCH");
        assertThat(due("agent-y")).contains("aiscore:" + a + " PRE_MATCH");

        JsonNode list = read(mvc.perform(asAdmin(get("/api/v1/watchlist")).param("from", at(Duration.ofHours(-1)))
            .param("to", at(Duration.ofHours(4)))).andReturn());
        assertThat(list.get("leagues").toString()).contains(league);
        for (JsonNode m : list.get("matches")) {
            String ext = m.get("externalMatchId").asText();
            if (ext.equals("aiscore:" + d)) assertThat(m.get("watched").asBoolean()).isTrue();
            if (ext.equals("aiscore:" + c)) assertThat(m.get("leagueWatched").asBoolean()).isTrue();
        }

        ok(send(put("/api/v1/watchlist/leagues"), Map.of("league", league, "watched", false)));
        assertThat(due("agent-x")).containsExactly("aiscore:" + d + " PRE_MATCH");
    }

    @Test
    void onlyAdminsUseTheWatchlistAndOnlyFeedMatchesCanBeWatched() throws Exception {
        assertThat(mvc.perform(get("/api/v1/watchlist/due").param("provider", "x1")).andReturn().getResponse().getStatus())
            .isEqualTo(401);
        assertThat(send(put("/api/v1/watchlist/matches/" + UUID.randomUUID()), Map.of("watched", true))
            .getResponse().getStatus()).isEqualTo(404);
        assertThat(mvc.perform(asAdmin(get("/api/v1/watchlist")).param("from", at(Duration.ZERO))
            .param("to", at(Duration.ofDays(5)))).andReturn().getResponse().getStatus()).isEqualTo(400);
    }
}

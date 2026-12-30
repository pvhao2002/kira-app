package com.matchmind.it;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** /api/v1/public/**: the scheduled agent's whole loop (feed, watchlist, predict, overdue, result) with no credentials. */
class PublicAgentIT extends IntegrationTestBase {
    private final String s = UUID.randomUUID().toString().substring(0, 8);

    private static String at(Duration fromNow) {
        return Instant.now().plus(fromNow).truncatedTo(ChronoUnit.SECONDS).toString();
    }

    private MvcResult postJson(String url, String body) throws Exception {
        return mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content(body)).andReturn();
    }

    private static int status(MvcResult r) {
        return r.getResponse().getStatus();
    }

    @Test
    void agentLoopWorksWithoutCredentials() throws Exception {
        String soon = at(Duration.ofMinutes(30)), past = at(Duration.ofHours(-3)), league = "Public League " + s;
        String odds = "[{\"market\": \"1X2\", \"homeOdds\": 2.1, \"drawOdds\": 3.4, \"awayOdds\": 3.5}]";
        String feed = """
            {"matches": [
             {"externalMatchId": "aiscore:soon%1$s", "league": "%2$s", "homeTeam": "Home soon%1$s", "awayTeam": "Away soon%1$s",
              "startTime": "%3$s", "status": "SCHEDULED", "odds": %5$s},
             {"externalMatchId": "aiscore:past%1$s", "league": "%2$s", "homeTeam": "Home past%1$s", "awayTeam": "Away past%1$s",
              "startTime": "%4$s", "status": "SCHEDULED", "odds": %5$s}]}""".formatted(s, league, soon, past, odds);
        MvcResult fed = postJson("/api/v1/public/matches/feed", feed);
        assertThat(status(fed)).as(fed.getResponse().getContentAsString()).isEqualTo(200);
        assertThat(read(fed).get("created").asInt()).isEqualTo(2);

        adminPost("/api/v1/providers", Map.of("code", "pub" + s, "name", "Public agent"));
        String prediction = """
            {"eventId": "e-pub-%1$s", "match": {"externalMatchId": "aiscore:soon%1$s", "homeTeam": "Home soon%1$s",
              "awayTeam": "Away soon%1$s", "startTime": "%2$s"},
             "predictionType": "PRE_MATCH", "predictedAt": "%3$s",
             "odds": [{"ref": "x", "market": "1X2", "stage": "PRE_MATCH", "homeOdds": 2.1, "drawOdds": 3.4, "awayOdds": 3.5}],
             "picks": [{"oddsRef": "x", "market": "1X2", "pick": "HOME", "probability": 0.5, "rank": 1}],
             "correctScore": {"home": 1, "away": 0, "probability": 0.1}}""".formatted(s, soon, at(Duration.ZERO));
        MvcResult stored = postJson("/api/v1/public/predictions?provider=pub" + s + "&model=m", prediction);
        assertThat(status(stored)).as(stored.getResponse().getContentAsString()).isEqualTo(201);
        // Providers are still created only by an admin: an unknown name is refused and leaves no row.
        MvcResult unknown = postJson("/api/v1/public/predictions?provider=nobody" + s + "&model=m", prediction);
        assertThat(status(unknown)).isEqualTo(400);
        assertThat(db.queryForObject("SELECT count(*) FROM providers WHERE code = ?", Integer.class, "nobody" + s)).isZero();

        JsonNode watch = read(mvc.perform(get("/api/v1/public/watchlist")
            .param("from", at(Duration.ZERO)).param("to", at(Duration.ofHours(2)))).andReturn());
        assertThat(watch.get("matches").toString()).contains("aiscore:soon" + s).doesNotContain("aiscore:past" + s);

        JsonNode overdue = read(mvc.perform(get("/api/v1/public/matches/overdue").param("size", "200")
            .param("search", "past" + s)).andReturn());
        assertThat(overdue.get("data").toString()).contains("aiscore:past" + s).doesNotContain("aiscore:soon" + s);

        MvcResult result = postJson("/api/v1/public/matches/feed/results", """
            {"externalMatchId": "aiscore:past%s", "status": "FINISHED", "finalScore": {"home": 2, "away": 1},
             "resultAt": "%s"}""".formatted(s, at(Duration.ZERO)));
        assertThat(status(result)).as(result.getResponse().getContentAsString()).isEqualTo(200);
    }
}

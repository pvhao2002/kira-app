package com.matchmind.it;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MatchOddsFeedIT extends IntegrationTestBase {
    private static final String KICK_OFF = Instant.now().plus(Duration.ofDays(1)).truncatedTo(ChronoUnit.HOURS).toString();
    private static final String ODDS = """
        [{"market": "1X2", "homeOdds": 2.10, "drawOdds": 3.40, "awayOdds": 3.50},
         {"market": "AH", "line": -0.25, "homeOdds": 1.95, "awayOdds": 1.95},
         {"market": "OU", "line": 2.5, "overOdds": 1.90, "underOdds": 2.00}]""";

    private static String match(String ext, String home, String away, String odds) {
        return """
            {"externalMatchId": "%s", "league": "Premier League", "homeTeam": "%s", "awayTeam": "%s",
             "startTime": "%s", "status": "SCHEDULED", "odds": %s}""".formatted(ext, home, away, KICK_OFF, odds);
    }

    private MvcResult post(String path, String body) throws Exception {
        return mvc.perform(asAdmin(MockMvcRequestBuilders.post("/api/v1/matches/feed" + path))
            .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn();
    }

    private MvcResult feed(String... matches) throws Exception {
        return post("", "{\"matches\": [" + String.join(",", matches) + "]}");
    }

    private JsonNode ok(MvcResult res) throws Exception {
        assertThat(res.getResponse().getStatus()).as(res.getResponse().getContentAsString()).isEqualTo(200);
        return read(res);
    }

    private int oddsRows(String ext) {
        return db.queryForObject("SELECT count(*) FROM match_odds o JOIN matches m ON m.id = o.match_id "
            + "WHERE m.external_match_id = ?", Integer.class, ext);
    }

    @Test
    void insertsMatchesThenUpdatesThemAndKeepsOnlyOddsThatMoved() throws Exception {
        String s = UUID.randomUUID().toString().substring(0, 8);
        String a = "aiscore:a" + s, b = "aiscore:b" + s;

        JsonNode first = ok(feed(match(a, "Arsenal", "Chelsea", ODDS), match(b, "Liverpool", "Everton", ODDS)));
        assertThat(first.get("received").asInt()).isEqualTo(2);
        assertThat(first.get("created").asInt()).isEqualTo(2);
        assertThat(first.get("oddsAdded").asInt()).isEqualTo(6);
        assertThat(first.get("rejected")).isEmpty();
        assertThat(db.queryForObject("SELECT league FROM matches WHERE external_match_id = ?", String.class, a))
            .isEqualTo("Premier League");

        // Same odds again: the match is updated, no snapshot is added.
        JsonNode same = ok(feed(match(a, "Arsenal", "Chelsea", ODDS)));
        assertThat(same.get("updated").asInt()).isEqualTo(1);
        assertThat(same.get("oddsAdded").asInt()).isZero();

        // Only AH moved (line and prices); 1.9 equals 1.90.
        String moved = ODDS.replace("\"line\": -0.25, \"homeOdds\": 1.95, \"awayOdds\": 1.95",
            "\"line\": -0.5, \"homeOdds\": 2.02, \"awayOdds\": 1.88").replace("1.90", "1.9");
        assertThat(ok(feed(match(a, "Arsenal", "Chelsea", moved))).get("oddsAdded").asInt()).isEqualTo(1);
        assertThat(oddsRows(a)).isEqualTo(4);
        List<BigDecimal> ahLines = db.queryForList("SELECT o.line FROM match_odds o JOIN matches m ON m.id = o.match_id "
            + "WHERE m.external_match_id = ? AND o.market = 'AH' ORDER BY o.received_at", BigDecimal.class, a);
        assertThat(ahLines).extracting(BigDecimal::doubleValue).containsExactly(-0.25, -0.5);
        assertThat(db.queryForObject("SELECT DISTINCT odds_stage FROM match_odds o JOIN matches m ON m.id = o.match_id "
            + "WHERE m.external_match_id = ?", String.class, a)).isEqualTo("PRE_MATCH");
    }

    @Test
    void aBadMatchIsRejectedAloneAndTheRestOfTheBatchIsStored() throws Exception {
        String s = UUID.randomUUID().toString().substring(0, 8);
        String good = "aiscore:g" + s, bad = "aiscore:x" + s;
        ok(feed(match(bad, "Arsenal", "Chelsea", ODDS)));

        JsonNode res = ok(feed(
            match(good, "Leeds", "Burnley", ODDS),
            match(bad, "Fulham", "Brentford", ODDS), // a known id with other teams
            match("aiscore:p" + s, "Wolves", "Brighton", "[{\"market\": \"AH\", \"homeOdds\": 1.9, \"awayOdds\": 1.9}]"),
            match("aiscore:d" + s, "Spurs", "Villa",
                "[{\"market\": \"OU\", \"line\": 2.5, \"overOdds\": 1.9, \"underOdds\": 1.9},"
                    + "{\"market\": \"OU\", \"line\": 3, \"overOdds\": 2.1, \"underOdds\": 1.7}]")));
        assertThat(res.get("created").asInt()).isEqualTo(1);
        assertThat(res.get("rejected")).hasSize(3);
        assertThat(res.get("rejected").get(0).get("code").asText()).isEqualTo("MATCH_MISMATCH");
        assertThat(res.get("rejected").get(1).get("fieldErrors").has("odds[0].line")).isTrue();
        assertThat(res.get("rejected").get(2).get("fieldErrors").get("odds[1].market").asText()).isEqualTo("only one item per market");
        assertThat(oddsRows(good)).isEqualTo(3);
        assertThat(db.queryForObject("SELECT count(*) FROM matches WHERE external_match_id = ?", Integer.class, "aiscore:p" + s))
            .isZero();
    }

    @Test
    void aNewMatchNeedsOddsButAKnownOneMayComeBackWithoutThem() throws Exception {
        String s = UUID.randomUUID().toString().substring(0, 8);
        String known = "aiscore:k" + s;
        ok(feed(match(known, "Arsenal", "Chelsea", ODDS)));

        JsonNode res = ok(feed(match("aiscore:n" + s, "Leeds", "Burnley", "[]"), match(known, "Arsenal", "Chelsea", "[]")));
        assertThat(res.get("rejected")).hasSize(1);
        assertThat(res.get("rejected").get(0).get("code").asText()).isEqualTo("ODDS_REQUIRED");
        assertThat(res.get("updated").asInt()).isEqualTo(1);
        assertThat(db.queryForObject("SELECT count(*) FROM matches WHERE external_match_id = ?", Integer.class, "aiscore:n" + s))
            .isZero();
    }

    @Test
    void logosAreAiScoreLinksKeptUntilANewOneComes() throws Exception {
        String s = UUID.randomUUID().toString().substring(0, 8);
        String ext = "aiscore:l" + s, logo = "https://img0.aiscore.com/football/team/a7d8df44.png!w80";
        String withLogos = match(ext, "Arsenal", "Chelsea", ODDS).replace("\"odds\":",
            "\"leagueLogo\": \"https://img0.aiscore.com/football/competition/9fb7.png\", \"homeLogo\": \"" + logo + "\", \"odds\":");
        ok(feed(withLogos));
        ok(feed(match(ext, "Arsenal", "Chelsea", "[]"))); // no logos sent: the stored ones stay
        assertThat(db.queryForMap("SELECT league_logo, home_logo, away_logo FROM matches WHERE external_match_id = ?", ext))
            .containsEntry("home_logo", logo).containsEntry("away_logo", null)
            .containsEntry("league_logo", "https://img0.aiscore.com/football/competition/9fb7.png");
        JsonNode listed = read(mvc.perform(asAdmin(MockMvcRequestBuilders.get("/api/v1/matches").param("search", ext))).andReturn());
        assertThat(listed.get("data").get(0).get("homeLogo").asText()).isEqualTo(logo);

        String bad = match("aiscore:x" + s, "Leeds", "Burnley", ODDS).replace("\"odds\":", "\"awayLogo\": \"https://evil.example/a.png\", \"odds\":");
        JsonNode res = ok(feed(bad, match("aiscore:y" + s, "Everton", "Fulham", ODDS)));
        assertThat(res.get("created").asInt()).isEqualTo(1);
        assertThat(res.get("rejected").get(0).get("fieldErrors").has("awayLogo")).isTrue();
    }

    @Test
    void liveStatsKeepOnlyTheLatestStateOfALiveMatch() throws Exception {
        String ext = "aiscore:l" + UUID.randomUUID().toString().substring(0, 8);
        String live = """
            {"externalMatchId": "%s", "homeTeam": "Arsenal", "awayTeam": "Chelsea", "startTime": "%s", "status": "LIVE",
             "odds": %s, "live": %s}""";
        String first = "{\"minute\": 20, \"score\": {\"home\": 0, \"away\": 0}, \"corners\": {\"home\": 2, \"away\": 1}}";
        String later = "{\"minute\": 55, \"score\": {\"home\": 1, \"away\": 0}, \"possession\": {\"home\": 58, \"away\": 42}}";
        String kickOff = Instant.now().minus(Duration.ofMinutes(30)).truncatedTo(ChronoUnit.MINUTES).toString();
        assertThat(ok(feed(live.formatted(ext, kickOff, ODDS, first))).get("liveUpdated").asInt()).isEqualTo(1);
        ok(feed(live.formatted(ext, kickOff, "[]", later)));

        Map<String, Object> row = db.queryForMap("SELECT s.* FROM match_live_stats s JOIN matches m ON m.id = s.match_id "
            + "WHERE m.external_match_id = ?", ext);
        assertThat(row.get("match_minute")).isEqualTo(55);
        assertThat(row.get("home_score")).isEqualTo(1);
        assertThat(((BigDecimal) row.get("possession_home")).intValue()).isEqualTo(58);
        assertThat(row.get("corners_home")).as("the latest state replaces the whole row").isNull();
        assertThat(db.queryForObject("SELECT status FROM matches WHERE external_match_id = ?", String.class, ext)).isEqualTo("LIVE");
        assertThat(db.queryForObject("SELECT DISTINCT odds_stage FROM match_odds o JOIN matches m ON m.id = o.match_id "
            + "WHERE m.external_match_id = ?", String.class, ext)).isEqualTo("LIVE");

        // Live stats belong to a LIVE match only.
        JsonNode bad = ok(feed(match("aiscore:z" + ext.substring(9), "Leeds", "Burnley", ODDS)
            .replace("\"odds\":", "\"live\": {\"minute\": 5}, \"odds\":")));
        assertThat(bad.get("rejected").get(0).get("fieldErrors").get("live").asText()).isEqualTo("only for a LIVE match");
    }

    @Test
    void oddsSnapshotsAreAppendOnly() throws Exception {
        String ext = "aiscore:i" + UUID.randomUUID().toString().substring(0, 8);
        ok(feed(match(ext, "Arsenal", "Chelsea", ODDS)));
        assertThatThrownBy(() -> db.update("UPDATE match_odds SET home_odds = 9 WHERE match_id = "
            + "(SELECT id FROM matches WHERE external_match_id = ?)", ext)).isInstanceOf(DataAccessException.class);
    }

    @Test
    void theAgentGuideExampleIsAccepted() throws Exception {
        String guide = Files.readString(Path.of("../docs/agents/aiscore-odds-feed.md"));
        int at = guide.indexOf("Request body example");
        JsonNode example = json.readTree(guide.substring(guide.indexOf('{', at)));
        assertThat(example.get("matches").get(0).get("externalMatchId").asText()).startsWith("aiscore:");
        ((com.fasterxml.jackson.databind.node.ObjectNode) example.get("matches").get(0))
            .put("externalMatchId", "aiscore:guide" + UUID.randomUUID().toString().substring(0, 8)); // reruns on one DB
        JsonNode res = ok(post("", json.writeValueAsString(example)));
        assertThat(res.get("rejected")).as(res.toString()).isEmpty();
        assertThat(res.get("oddsAdded").asInt()).isEqualTo(3);
        assertThat(res.get("liveUpdated").asInt()).isZero(); // the daily fetch sends no live stats
    }

    @Test
    void resultsAreTakenByExternalMatchIdAndOnlyWithASignedInAdmin() throws Exception {
        String ext = "aiscore:r" + UUID.randomUUID().toString().substring(0, 8);
        String kickOff = Instant.now().minus(Duration.ofHours(2)).truncatedTo(ChronoUnit.MINUTES).toString();
        ok(feed(match(ext, "Arsenal", "Chelsea", ODDS).replace(KICK_OFF, kickOff)));
        String result = """
            {"externalMatchId": "%s", "status": "FINISHED", "finalScore": {"home": 2, "away": 1},
             "halfTimeScore": {"home": 1, "away": 0}, "resultAt": "%s"}""".formatted(ext, Instant.now());

        assertThat(ok(post("/results", result)).get("changed").asBoolean()).isTrue();
        assertThat(db.queryForObject("SELECT status FROM matches WHERE external_match_id = ?", String.class, ext))
            .isEqualTo("FINISHED");
        assertThat(post("/results", result.replace(ext, "aiscore:unknown")).getResponse().getStatus()).isEqualTo(404);

        MvcResult anonymous = mvc.perform(MockMvcRequestBuilders.post("/api/v1/matches/feed/results")
            .contentType(MediaType.APPLICATION_JSON).content(result)).andReturn();
        assertThat(anonymous.getResponse().getStatus()).isEqualTo(401);
    }
}

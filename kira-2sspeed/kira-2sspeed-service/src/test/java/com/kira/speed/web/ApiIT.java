package com.kira.speed.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.speed.store.Run;
import com.kira.speed.store.Runway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What a browser and a chat app ask for over HTTP. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiIT {
    private static final ObjectMapper JSON = new ObjectMapper();
    @TempDir
    static Path dir;

    @DynamicPropertySource
    static void folder(DynamicPropertyRegistry registry) {
        registry.add("app.data-dir", () -> dir.toString());
    }

    @Value("${local.server.port}")
    int port;
    private final HttpClient http = HttpClient.newHttpClient();

    private HttpResponse<String> get(String path) throws IOException, InterruptedException {
        return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> post(String path, String body, String... headers) throws IOException, InterruptedException {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        if (headers.length > 0) request.headers(headers);
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void aChallengeGoesOutAndComesBack() throws Exception {
        Run run = Runway.run("Hào", 0, 65_123);
        HttpResponse<String> sent = post("/api/runs", JSON.writeValueAsString(run));
        assertEquals(200, sent.statusCode());
        String id = JSON.readTree(sent.body()).path("id").asText();
        HttpResponse<String> got = get("/api/runs/" + id);
        assertEquals(200, got.statusCode());
        assertEquals(run, JSON.readValue(got.body(), Run.class));
        assertEquals(404, get("/api/runs/ZZZZZZZZ").statusCode());

        HttpResponse<String> page = get("/thach-dau/" + id);
        assertEquals(200, page.statusCode());
        assertTrue(page.headers().firstValue("Content-Type").orElse("").startsWith("text/html"));
        assertTrue(page.body().contains("<meta property=\"og:title\" content=\"Hào thách bạn: Nguyễn Huệ, 1:05.123\">"), page.body());
        assertTrue(page.body().contains("<meta property=\"og:image\" content=\"https://speed.kira.id.vn/xem-truoc/nguyen-hue.jpg\">"), page.body());
        assertTrue(page.body().contains("<script src=\"/vao.js\"></script>"));
    }

    @Test
    void aNameIsNeverMarkup() throws Exception {
        String id = JSON.readTree(post("/api/runs", JSON.writeValueAsString(Runway.run("\"><script>a", 0, 60_000))).body()).path("id").asText();
        String page = get("/thach-dau/" + id).body();
        assertFalse(page.contains("<script>a"));
        assertTrue(page.contains("&quot;&gt;&lt;script&gt;a"), page);
    }

    @Test
    void aLinkThatIsGoneStillLeadsIntoTheGame() throws Exception {
        for (String id : new String[]{"ZZZZZZZZ", "%3Cscript%3E", "x"}) {
            HttpResponse<String> page = get("/thach-dau/" + id);
            assertEquals(200, page.statusCode());
            assertTrue(page.body().contains("og:title\" content=\"Kira 2S Speed\""));
            assertFalse(page.body().contains("<script>"));
        }
    }

    @Test
    void nonsenseIsRefused() throws Exception {
        for (String body : new String[]{"", "[]", "null", "{}", "{\"map\":\"x\"}", "{\"map\":0,\"laps\":2,\"ms\":60000,\"name\":\"a\",\"road\":1,\"path\":\"AAAA\"}"}) {
            assertEquals(400, post("/api/runs", body).statusCode(), body);
            assertEquals(400, post("/api/top", body, "X-Rider", "rider-ann-0000001").statusCode(), body);
        }
        assertEquals(413, post("/api/runs", "{\"path\":\"" + "A".repeat(200_000) + "\"}").statusCode());
        assertEquals(404, get("/api/top/99").statusCode());
        assertEquals(400, get("/api/top/abc").statusCode());
    }

    @Test
    void theTableShowsWhoIsMeantAndHidesTheirNumber() throws Exception {
        String ann = "rider-ann-0000001";
        HttpResponse<String> sent = post("/api/top", JSON.writeValueAsString(Runway.run("Ann", 3, 70_000)), "X-Rider", ann);
        assertEquals(1, JSON.readTree(sent.body()).path("rank").asInt());
        post("/api/top", JSON.writeValueAsString(Runway.run("Bo", 3, 80_000)), "X-Rider", "rider-bo-00000002");
        HttpResponse<String> table = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/top/3")).header("X-Rider", ann).build(),
                HttpResponse.BodyHandlers.ofString());
        JsonNode rows = JSON.readTree(table.body()).path("rows");
        assertEquals(2, rows.size());
        assertTrue(rows.get(0).path("own").asBoolean());
        assertFalse(rows.get(1).path("own").asBoolean());
        assertFalse(table.body().contains("rider-"));
        assertEquals(200, get("/api/runs/" + rows.get(1).path("run").asText()).statusCode());
        assertEquals(400, post("/api/top", JSON.writeValueAsString(Runway.run("Ann", 3, 70_000))).statusCode(), "without a number there is no row");
    }

    @Test
    void driftPointsHaveATableOfTheirOwn() throws Exception {
        String ann = "rider-ann-0000001";
        assertEquals(1, JSON.readTree(post("/api/top/drift", JSON.writeValueAsString(Runway.drift("Ann", 4, 90_000, 4_000)), "X-Rider", ann).body()).path("rank").asInt());
        JsonNode rows = JSON.readTree(get("/api/top/drift/4").body()).path("rows");
        assertEquals(4_000, rows.get(0).path("points").asInt());
        assertEquals(0, JSON.readTree(get("/api/top/4").body()).path("rows").size());
        assertEquals(400, post("/api/top/drift", JSON.writeValueAsString(Runway.drift("Ann", 4, 90_000, 4_000_000)), "X-Rider", ann).statusCode());
        assertEquals(404, get("/api/top/drift/99").statusCode());
    }

    @Test
    void theRushHourHasATableOfItsOwn() throws Exception {
        String ann = "rider-ann-0000001";
        String run = JSON.writeValueAsString(Runway.rush("Ann", 4, 9_000, 700));
        assertEquals(1, JSON.readTree(post("/api/top/rush", run, "X-Rider", ann).body()).path("rank").asInt());
        assertEquals(700, JSON.readTree(get("/api/top/rush/4").body()).path("rows").get(0).path("points").asInt());
        assertEquals(400, post("/api/top/drift", run, "X-Rider", ann).statusCode());
        assertEquals(400, post("/api/runs", run).statusCode(), "nobody races against it");
        assertEquals(404, get("/api/top/rush/99").statusCode());
    }

    @Test
    void countsWithoutAskingWho() throws Exception {
        assertEquals(204, post("/api/count/race", "").statusCode());
        assertEquals(204, post("/api/count/unsinn", "").statusCode());
        assertTrue(Files.readString(dir.resolve("counts.csv")).contains(",0,0,0,0,1,0,0"));
        assertEquals(404, get("/counts.csv").statusCode());
    }
}

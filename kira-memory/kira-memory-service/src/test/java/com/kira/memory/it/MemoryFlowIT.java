package com.kira.memory.it;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.memory.media.SimilarPhotos;
import com.kira.memory.media.TestImages;
import com.kira.memory.shared.Utc;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.MySQLContainer;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "app.jwt.secret=" + MemoryFlowIT.JWT_SECRET,
    "app.media-url-secret=integration-media-secret-with-at-least-32-chars",
    "storage.hugging-face.repo=kira/memories", "storage.hugging-face.token=" + HubStub.TOKEN,
    "storage.r2.bucket=memories", "storage.r2.access-key=test", "storage.r2.secret-key=test",
    "storage.r2.region=us-east-1", "storage.r2.part-size=5MB", "app.upload.chunk-size=1MB"})
class MemoryFlowIT {
    static final String JWT_SECRET = "integration-test-secret-with-at-least-32-chars";
    /** bcrypt of the seeded password 14062018, as in V1. */
    static final String SEEDED_HASH = "$2y$10$dZ/whZTIG9AjCiZv5usOYuPjgt7yxjFD.iHrRi5VP7nuo5Oc4CVRu";
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.0");
    static final GenericContainer<?> S3 = new GenericContainer<>("adobe/s3mock:4.7.0")
        .withEnv("COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS", "memories").withExposedPorts(9090);
    static final HubStub HUB = new HubStub();
    static final CloudflareStub CF = new CloudflareStub();
    /** The site as Cloudflare caches it. */
    static final String SITE = "https://memory.test";

    static {
        MYSQL.start();
        S3.start();
    }

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", MYSQL::getJdbcUrl);
        r.add("spring.datasource.username", MYSQL::getUsername);
        r.add("spring.datasource.password", MYSQL::getPassword);
        r.add("storage.hugging-face.base-url", HUB::url);
        r.add("storage.r2.endpoint", () -> "http://" + S3.getHost() + ":" + S3.getMappedPort(9090));
        r.add("cdn.cloudflare.api-base", CF::url);
        r.add("cdn.cloudflare.zone-id", () -> CloudflareStub.ZONE);
        r.add("cdn.cloudflare.api-token", () -> CloudflareStub.TOKEN);
        r.add("cdn.cloudflare.site-url", () -> SITE);
    }

    @Autowired TestRestTemplate rest;
    @Autowired JdbcClient jdbc;
    @Autowired com.kira.memory.identity.LoginRateLimiter limiter;
    @Autowired com.kira.memory.identity.SessionTokens tokens;
    @Autowired SimilarPhotos similar;
    @Autowired com.kira.memory.media.MediaService mediaService;
    @LocalServerPort int port;
    final ObjectMapper json = new ObjectMapper();

    @BeforeEach
    void clean() {
        jdbc.sql("DELETE FROM media").update();
        jdbc.sql("DELETE FROM memory_group").update();
        jdbc.sql("DELETE FROM message").update();
        jdbc.sql("DELETE FROM cycle_start").update();
        jdbc.sql("UPDATE app_setting SET value = 'HUGGING_FACE' WHERE name = 'storage_provider'").update();
        jdbc.sql("DELETE FROM app_setting WHERE name = 'banner_media_id'").update();
        HUB.multipartChunk = 0;
        HUB.failDelete = null;
        HUB.commits.set(0);
        HUB.commitDelayMs = 0;
        CF.purges.clear();
        CF.fail = false;
        // The rows above are gone, so their Hub files are orphans; dropping them keeps file counts per test.
        HUB.files.clear();
        // Password tests change these: every test starts from the seeded password and no failed attempts.
        jdbc.sql("UPDATE users SET password_hash = ?").param(SEEDED_HASH).update();
        limiter.succeeded("admin");
        limiter.succeeded("love");
    }

    // ---- auth ----

    @Test
    void onlyTheTwoSeededAccountsCanLogIn() throws Exception {
        assertEquals("ADMIN", login("admin").get("role"));
        ResponseEntity<String> love = rest.postForEntity("/api/auth/login", Map.of("username", "love", "password", "14062018"), String.class);
        assertEquals(200, love.getStatusCode().value());
        String cookie = love.getHeaders().getFirst(HttpHeaders.SET_COOKIE);
        assertTrue(cookie.contains("HttpOnly") && cookie.contains("SameSite=Strict"), cookie);
        assertEquals("VIEWER", json.readTree(love.getBody()).path("role").asText());

        assertEquals(401, rest.postForEntity("/api/auth/login", Map.of("username", "admin", "password", "wrong"), String.class).getStatusCode().value());
        assertEquals(401, rest.postForEntity("/api/auth/login", Map.of("username", "nobody", "password", "14062018"), String.class).getStatusCode().value());
        assertEquals(401, rest.postForEntity("/api/auth/register", Map.of("username", "x", "password", "y"), String.class).getStatusCode().value(),
            "there is no registration endpoint");
        assertEquals(401, rest.getForEntity("/api/media", String.class).getStatusCode().value());
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", "km_session=forged.token.value", null).getStatusCode().value());
    }

    @Test
    void wrongPasswordsLockTheAccountButUnknownNamesAreNotTracked() {
        // Unique per run: the limiter is shared by the whole test context.
        for (int i = 0; i < 12; i++) {
            assertEquals(401, rest.postForEntity("/api/auth/login",
                Map.of("username", "ghost" + i, "password", "x"), String.class).getStatusCode().value());
        }
        for (int i = 0; i < 10; i++) {
            assertEquals(401, rest.postForEntity("/api/auth/login",
                Map.of("username", "love", "password", "wrong"), String.class).getStatusCode().value());
        }
        ResponseEntity<String> locked = rest.postForEntity("/api/auth/login", Map.of("username", "love", "password", "14062018"), String.class);
        assertEquals(429, locked.getStatusCode().value(), "even the right password waits once the limit is hit");
        assertTrue(limiter.tracking("love"));
        assertFalse(limiter.tracking("ghost0"), "made-up names are never remembered");
        limiter.succeeded("love");
    }

    @Test
    void viewerCannotChangeAnything() {
        String love = (String) login("love").get("cookie");
        assertEquals(200, call(HttpMethod.GET, "/api/media", love, null).getStatusCode().value());
        assertEquals(403, upload(love, Map.of()).getStatusCode().value());
        assertEquals(403, call(HttpMethod.PUT, "/api/admin/settings", love, Map.of("widgetShape", "star")).getStatusCode().value());
        assertEquals(403, call(HttpMethod.POST, "/api/admin/groups", love, Map.of("name", "x", "pinned", false)).getStatusCode().value());
    }

    // ---- passwords ----

    @Test
    void changingThePasswordSignsOutTheOtherSessionsOfThatAccount() throws Exception {
        String admin = (String) login("admin").get("cookie");
        String otherDevice = (String) login("admin").get("cookie");
        String love = (String) login("love").get("cookie");

        ResponseEntity<String> changed = changePassword(admin, "14062018", "mat-khau-moi");
        assertEquals("admin", body(changed).path("username").asText());
        String setCookie = changed.getHeaders().getFirst(HttpHeaders.SET_COOKIE);
        assertTrue(setCookie.contains("HttpOnly") && setCookie.contains("SameSite=Strict"), setCookie);
        String fresh = setCookie.split(";")[0];

        assertEquals(200, call(HttpMethod.GET, "/api/auth/me", fresh, null).getStatusCode().value());
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", admin, null).getStatusCode().value());
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", otherDevice, null).getStatusCode().value());
        assertEquals(200, call(HttpMethod.GET, "/api/auth/me", love, null).getStatusCode().value(), "the other account stays signed in");
        assertEquals(401, loginWith("admin", "14062018").getStatusCode().value());
        assertEquals(200, loginWith("admin", "mat-khau-moi").getStatusCode().value());
    }

    @Test
    void wrongCurrentPasswordCountsTowardTheLoginLimit() {
        String admin = (String) login("admin").get("cookie");
        ResponseEntity<String> wrong = changePassword(admin, "doan-bua", "mat-khau-moi");
        assertEquals(400, wrong.getStatusCode().value());
        assertEquals("WRONG_PASSWORD", code(wrong));
        assertEquals("Mật khẩu hiện tại không đúng", read(wrong).path("message").asText());
        assertTrue(limiter.tracking("admin"));

        for (int i = 1; i < 10; i++) changePassword(admin, "doan-bua", "mat-khau-moi");
        ResponseEntity<String> blocked = changePassword(admin, "14062018", "mat-khau-moi");
        assertEquals(429, blocked.getStatusCode().value(), "even the right password waits once the limit is hit");
        assertEquals("TOO_MANY_ATTEMPTS", code(blocked));
        assertEquals(429, loginWith("admin", "14062018").getStatusCode().value(), "login shares the limit");
        assertEquals(200, call(HttpMethod.GET, "/api/auth/me", admin, null).getStatusCode().value(), "nothing changed");
    }

    @Test
    void newPasswordMustDifferAndFitTheLimits() {
        String admin = (String) login("admin").get("cookie");
        ResponseEntity<String> same = changePassword(admin, "14062018", "14062018");
        assertEquals(400, same.getStatusCode().value());
        assertEquals("SAME_PASSWORD", code(same));
        // The last one is 25 characters but 75 bytes, past what bcrypt can hash.
        for (String bad : List.of("ngan", " ".repeat(8), "x".repeat(101), "ệ".repeat(25))) {
            ResponseEntity<String> r = changePassword(admin, "14062018", bad);
            assertEquals(400, r.getStatusCode().value(), bad);
            assertEquals("VALIDATION_ERROR", code(r), bad);
        }
        assertEquals(200, call(HttpMethod.GET, "/api/auth/me", admin, null).getStatusCode().value(), "the session survives");
    }

    @Test
    void adminResetsTheOtherAccountsPassword() throws Exception {
        String admin = (String) login("admin").get("cookie");
        Map<String, Object> loveLogin = login("love");
        String love = (String) loveLogin.get("cookie");
        String legacy = legacyToken(((Number) loveLogin.get("id")).longValue(), "love", "VIEWER", "Em");
        assertEquals(0, tokens.read(legacy).orElseThrow().version(), "a cookie from before V2 counts as version 0");

        assertEquals(403, resetPassword(love, "admin", "chiem-quyen-123").getStatusCode().value());
        assertEquals(204, resetPassword(admin, "love", "mat-khau-cua-em").getStatusCode().value());
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", love, null).getStatusCode().value(), "love is signed out everywhere");
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", "km_session=" + legacy, null).getStatusCode().value(),
            "so a reset ends it as well");
        assertEquals(200, call(HttpMethod.GET, "/api/auth/me", admin, null).getStatusCode().value());
        assertEquals(401, loginWith("love", "14062018").getStatusCode().value());
        assertEquals(200, loginWith("love", "mat-khau-cua-em").getStatusCode().value());

        for (String self : List.of("admin", "ADMIN")) {
            ResponseEntity<String> r = resetPassword(admin, self, "mat-khau-moi");
            assertEquals(400, r.getStatusCode().value(), self);
            assertEquals("USE_CHANGE_PASSWORD", code(r), self);
        }
        ResponseEntity<String> unknown = resetPassword(admin, "nobody", "mat-khau-moi");
        assertEquals(404, unknown.getStatusCode().value());
        assertEquals("NOT_FOUND", code(unknown));
        assertEquals("VALIDATION_ERROR", code(resetPassword(admin, "love", "ngan")));
    }

    // ---- media + storage ----

    @Test
    void uploadToHuggingFaceAndServeCacheableBytes() throws Exception {
        String admin = (String) login("admin").get("cookie");
        byte[] photo = "fake-jpeg-photo-bytes-0123456789".getBytes();
        JsonNode m = body(upload(admin, Map.of("bytes", photo, "caption", "  Lần đầu hẹn hò ❤  ")));
        assertEquals("HUGGING_FACE", m.path("provider").asText());
        assertEquals("Lần đầu hẹn hò ❤", m.path("caption").asText());
        assertTrue(m.path("url").asText().matches("/m/\\d+/[A-Za-z0-9_-]{22}/o\\.jpg"), m.path("url").asText());
        assertEquals(2, HUB.files.size(), "original + thumbnail committed");
        assertEquals(1, HUB.commits.get(), "original and thumbnail go up in one commit");
        assertTrue(HUB.files.keySet().stream().allMatch(k -> k.matches("memories/\\d{4}/\\d{2}/[0-9a-f-]{36}(_thumb)?\\.jpg")),
            HUB.files.keySet().toString());

        ResponseEntity<byte[]> original = rest.getForEntity(m.path("url").asText(), byte[].class);
        assertEquals(200, original.getStatusCode().value());
        assertArrayEquals(photo, original.getBody());
        assertEquals("public, max-age=31536000, immutable", original.getHeaders().getCacheControl());
        assertEquals("image/jpeg", original.getHeaders().getContentType().toString());
        assertNull(original.getHeaders().get(HttpHeaders.SET_COOKIE), "a Set-Cookie would stop Cloudflare caching");
        assertTrue(HUB.cdnAuthHeaders.stream().allMatch("null"::equals), "the HF token must not follow the redirect");

        ResponseEntity<byte[]> thumb = rest.getForEntity(m.path("thumbUrl").asText(), byte[].class);
        assertArrayEquals("thumb".getBytes(), thumb.getBody());

        HttpHeaders range = new HttpHeaders();
        range.set("Range", "bytes=0-3");
        ResponseEntity<byte[]> part = rest.exchange(m.path("url").asText(), HttpMethod.GET, new HttpEntity<>(range), byte[].class);
        assertEquals(206, part.getStatusCode().value());
        assertArrayEquals("fake".getBytes(), part.getBody());
        assertEquals("bytes 0-3/" + photo.length, part.getHeaders().getFirst("Content-Range"));

        String tampered = m.path("url").asText().replaceAll("/m/(\\d+)/[^/]+/", "/m/$1/AAAAAAAAAAAAAAAAAAAAAA/");
        assertEquals(404, rest.getForEntity(tampered, byte[].class).getStatusCode().value());
        assertEquals(404, rest.getForEntity(m.path("url").asText().replace("o.jpg", "o.png"), byte[].class).getStatusCode().value());
        assertEquals(404, rest.getForEntity(m.path("thumbUrl").asText().replace("/t.jpg", "/o.jpg"), byte[].class).getStatusCode().value(),
            "the thumbnail signature must not unlock the original");

        assertEquals(200, call(HttpMethod.DELETE, "/api/admin/media/" + m.path("id").asLong(), admin, null).getStatusCode().value());
        assertEquals(200, rest.getForEntity(m.path("thumbUrl").asText(), byte[].class).getStatusCode().value(), "the trash still shows it");
        assertEquals(1, body(purge(admin, List.of(m.path("id").asLong()))).path("deleted").asInt());
        assertEquals(0, HUB.files.size());
        assertEquals(404, rest.getForEntity(m.path("url").asText(), byte[].class).getStatusCode().value());
    }

    @Test
    void overlappingStoresCommitToTheHubOneAtATime() throws Exception {
        HUB.commitDelayMs = 400;
        String admin = (String) login("admin").get("cookie");
        // Both files reach the server before either is stored, as when the dialog sends the next file meanwhile.
        String first = sendOnly(admin, "first-photo".getBytes());
        String second = sendOnly(admin, "second-photo".getBytes());
        body(awaitStored(admin, first));
        body(awaitStored(admin, second));
        assertEquals(2, HUB.commits.get());
    }

    @Test
    void largeHuggingFaceUploadUsesMultipart() throws Exception {
        HUB.multipartChunk = 10;
        String admin = (String) login("admin").get("cookie");
        byte[] video = "0123456789abcdefghijklmnopqrstuvwxyz-video".getBytes();
        JsonNode m = body(upload(admin, Map.of("bytes", video, "type", "video/mp4", "name", "clip.mp4")));
        assertEquals("VIDEO", m.path("kind").asText());
        assertTrue(m.path("url").asText().endsWith("/o.mp4"));
        assertEquals(1, HUB.commits.get());
        assertArrayEquals(video, rest.getForEntity(m.path("url").asText(), byte[].class).getBody());
    }

    @Test
    void adminSwitchesNewUploadsToR2AndOldOnesStillLoad() throws Exception {
        String admin = (String) login("admin").get("cookie");
        JsonNode onHf = body(upload(admin, Map.of("bytes", "hf-photo".getBytes())));
        JsonNode settings = body(call(HttpMethod.PUT, "/api/admin/settings", admin, Map.of("storageProvider", "R2")));
        assertEquals("R2", settings.path("storageProvider").asText());

        JsonNode onR2 = body(upload(admin, Map.of("bytes", "r2-photo".getBytes(), "type", "image/png", "name", "a.png")));
        assertEquals("R2", onR2.path("provider").asText());
        assertArrayEquals("r2-photo".getBytes(), rest.getForEntity(onR2.path("url").asText(), byte[].class).getBody());
        assertArrayEquals("hf-photo".getBytes(), rest.getForEntity(onHf.path("url").asText(), byte[].class).getBody());

        HttpHeaders range = new HttpHeaders();
        range.set("Range", "bytes=3-7");
        ResponseEntity<byte[]> part = rest.exchange(onR2.path("url").asText(), HttpMethod.GET, new HttpEntity<>(range), byte[].class);
        assertEquals(206, part.getStatusCode().value());
        assertArrayEquals("photo".getBytes(), part.getBody());

        assertEquals(200, call(HttpMethod.DELETE, "/api/admin/media/" + onR2.path("id").asLong(), admin, null).getStatusCode().value());
        assertEquals(1, body(purge(admin, List.of(onR2.path("id").asLong()))).path("deleted").asInt());
        assertEquals(404, rest.getForEntity(onR2.path("url").asText(), byte[].class).getStatusCode().value());
    }

    @Test
    void rejectsBadUploads() {
        String admin = (String) login("admin").get("cookie");
        assertEquals("UNSUPPORTED_FILE", code(upload(admin, Map.of("type", "application/x-msdownload", "name", "a.exe"))));
        assertEquals("INVALID_THUMB", code(upload(admin, Map.of("thumbType", "image/png"))));
        assertEquals("INVALID_GROUP", code(upload(admin, Map.of("groupId", "999999"))));
    }

    @Test
    void deletingMovesToTheTrashAndRestoreBringsItBack() throws Exception {
        String admin = (String) login("admin").get("cookie");
        String love = (String) login("love").get("cookie");
        long g = body(call(HttpMethod.POST, "/api/admin/groups", admin, Map.of("name", "Đà Lạt", "pinned", false))).path("id").asLong();
        long a = body(upload(admin, Map.of("takenAt", "2000", "groupId", String.valueOf(g)))).path("id").asLong();
        long b = body(upload(admin, Map.of("takenAt", "1000", "groupId", String.valueOf(g)))).path("id").asLong();

        assertEquals(403, deleteMany(love, List.of(a)).getStatusCode().value());
        assertEquals("VALIDATION_ERROR", code(deleteMany(admin, List.of())));
        assertEquals(1, body(deleteMany(admin, List.of(a, 999_999L))).path("deleted").asInt(), "unknown ids are skipped");
        assertEquals(List.of(b), ids(body(call(HttpMethod.GET, "/api/media", love, null))), "trashed items leave the feed");
        assertEquals(1, body(call(HttpMethod.GET, "/api/groups", admin, null)).get(0).path("count").asInt());
        assertEquals(4, HUB.files.size(), "nothing leaves storage yet");
        assertEquals(CF.purges, List.of(), "nor Cloudflare's cache");

        JsonNode trash = body(call(HttpMethod.GET, "/api/admin/trash", admin, null));
        assertEquals(List.of(a), ids(trash));
        assertFalse(trash.path("items").get(0).path("deletedAt").isNull());
        assertEquals(403, call(HttpMethod.GET, "/api/admin/trash", love, null).getStatusCode().value());

        assertEquals(1, body(call(HttpMethod.POST, "/api/admin/media/restore", admin, Map.of("ids", List.of(a)))).path("restored").asInt());
        assertEquals(List.of(a, b), ids(body(call(HttpMethod.GET, "/api/media", admin, null))));
        assertEquals(List.of(), ids(body(call(HttpMethod.GET, "/api/admin/trash", admin, null))));
        assertEquals(200, call(HttpMethod.DELETE, "/api/admin/media/" + b, admin, null).getStatusCode().value());
        assertEquals(List.of(b), ids(body(call(HttpMethod.GET, "/api/admin/trash", admin, null))), "one by one too");
    }

    @Test
    void purgeDeletesOnlyTrashedItemsForeverAndStopsAtTheFirstStorageError() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long a = body(upload(admin, Map.of())).path("id").asLong();
        long b = body(upload(admin, Map.of())).path("id").asLong();
        long c = body(upload(admin, Map.of())).path("id").asLong();
        long d = body(upload(admin, Map.of())).path("id").asLong();
        deleteMany(admin, List.of(a, b, d));

        assertEquals(1, body(purge(admin, List.of(a, c, 999_999L))).path("deleted").asInt(), "items not in the trash are skipped");
        assertEquals(List.of(d, b), ids(body(call(HttpMethod.GET, "/api/admin/trash", admin, null))));
        assertTrue(ids(body(call(HttpMethod.GET, "/api/media", admin, null))).contains(c));
        assertEquals(6, HUB.files.size(), "a's two objects went");

        HUB.failDelete = jdbc.sql("SELECT object_key FROM media WHERE id = ?").param(d).query(String.class).single();
        ResponseEntity<String> failed = purge(admin, List.of(b, d));
        assertEquals(502, failed.getStatusCode().value());
        assertEquals("STORAGE_FAILED", code(failed));
        assertEquals(List.of(d), ids(body(call(HttpMethod.GET, "/api/admin/trash", admin, null))), "what was purged before the error stays purged");
    }

    @Test
    void purgingMediaPurgesItsUrlsFromCloudflare() throws Exception {
        String admin = (String) login("admin").get("cookie");
        JsonNode b = body(upload(admin, Map.of()));
        JsonNode c = body(upload(admin, Map.of()));
        JsonNode d = body(upload(admin, Map.of()));
        JsonNode e = body(upload(admin, Map.of()));
        deleteMany(admin, List.of(b.path("id").asLong(), c.path("id").asLong(), d.path("id").asLong(), e.path("id").asLong()));
        assertEquals(List.of(), CF.purges);

        assertEquals(2, body(purge(admin, List.of(b.path("id").asLong(), 999_999L, c.path("id").asLong()))).path("deleted").asInt());
        assertEquals(List.of(java.util.stream.Stream.concat(cached(b).stream(), cached(c).stream()).toList()), CF.purges,
            "one purge for the whole batch");

        CF.purges.clear();
        HUB.failDelete = jdbc.sql("SELECT object_key FROM media WHERE id = ?").param(e.path("id").asLong()).query(String.class).single();
        assertEquals(502, purge(admin, List.of(d.path("id").asLong(), e.path("id").asLong())).getStatusCode().value());
        assertEquals(List.of(cached(d)), CF.purges, "what a failed batch purged still leaves the cache");

        CF.purges.clear();
        HUB.failDelete = null;
        CF.fail = true;
        assertEquals(1, body(purge(admin, List.of(e.path("id").asLong()))).path("deleted").asInt(),
            "a Cloudflare outage neither fails nor undoes a purge");
        assertEquals(404, rest.getForEntity(e.path("url").asText(), byte[].class).getStatusCode().value());
    }

    @Test
    void trashOlderThanThirtyDaysIsPurged() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long old = body(upload(admin, Map.of())).path("id").asLong();
        long recent = body(upload(admin, Map.of())).path("id").asLong();
        deleteMany(admin, List.of(old, recent));
        jdbc.sql("UPDATE media SET deleted_at = ? WHERE id = ?").params(Utc.db(Instant.now().minus(java.time.Duration.ofDays(31))), old).update();

        assertEquals(1, mediaService.purgeExpired());
        assertEquals(List.of(recent), ids(body(call(HttpMethod.GET, "/api/admin/trash", admin, null))));
    }

    @Test
    void onThisDayListsPhotosFromThisDayInEarlierYears() throws Exception {
        String love = (String) login("love").get("cookie");
        String admin = (String) login("admin").get("cookie");
        ZoneId vn = ZoneId.of("Asia/Ho_Chi_Minh");
        LocalDate today = LocalDate.now(vn);
        java.util.function.Function<LocalDate, String> noon = d -> String.valueOf(d.atTime(12, 0).atZone(vn).toInstant().toEpochMilli());
        long lastYear = body(upload(admin, Map.of("takenAt", noon.apply(today.minusYears(1))))).path("id").asLong();
        long twoYears = body(upload(admin, Map.of("takenAt", noon.apply(today.minusYears(2))))).path("id").asLong();
        body(upload(admin, Map.of("takenAt", noon.apply(today))));
        body(upload(admin, Map.of("takenAt", noon.apply(today.minusYears(1).minusDays(1)))));
        long trashed = body(upload(admin, Map.of("takenAt", noon.apply(today.minusYears(3))))).path("id").asLong();
        deleteMany(admin, List.of(trashed));

        assertEquals(List.of(lastYear, twoYears), ids(body(call(HttpMethod.GET, "/api/media/on-this-day", love, null))));
    }

    @Test
    void badUploadDetailsAreA400() {
        String admin = (String) login("admin").get("cookie");
        assertEquals("VALIDATION_ERROR", code(upload(admin, Map.of("takenAt", "2026-01-01T09:00:00Z"))));
    }

    @Test
    void feedPagesByTakenDateAndFiltersByGroup() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long g1 = body(call(HttpMethod.POST, "/api/admin/groups", admin, Map.of("name", "Đà Lạt", "pinned", false))).path("id").asLong();
        long a = body(upload(admin, Map.of("takenAt", "1000", "groupId", String.valueOf(g1)))).path("id").asLong();
        long b = body(upload(admin, Map.of("takenAt", "3000"))).path("id").asLong();
        long c = body(upload(admin, Map.of("takenAt", "2000"))).path("id").asLong();

        JsonNode page1 = body(call(HttpMethod.GET, "/api/media?limit=2", admin, null));
        assertEquals(List.of(b, c), ids(page1));
        JsonNode page2 = body(call(HttpMethod.GET, "/api/media?limit=2&cursor=" + page1.path("nextCursor").asText(), admin, null));
        assertEquals(List.of(a), ids(page2));
        assertTrue(page2.path("nextCursor").isNull());

        assertEquals(List.of(a), ids(body(call(HttpMethod.GET, "/api/media?groupId=" + g1, admin, null))));
        assertEquals(List.of(b, c), ids(body(call(HttpMethod.GET, "/api/media?ungrouped=true", admin, null))));

        assertEquals(2, body(call(HttpMethod.POST, "/api/admin/media/move", admin, Map.of("ids", List.of(b, c), "groupId", g1))).path("moved").asInt());
        assertEquals(List.of(b, c, a), ids(body(call(HttpMethod.GET, "/api/media?groupId=" + g1, admin, null))));

        Map<String, Object> edit = new java.util.HashMap<>();
        edit.put("caption", "Mãi bên nhau");
        edit.put("groupId", null);
        JsonNode edited = body(call(HttpMethod.PUT, "/api/admin/media/" + a, admin, edit));
        assertEquals("Mãi bên nhau", edited.path("caption").asText());
        assertTrue(edited.path("groupId").isNull());
    }

    @Test
    void pinnedGroupsComeFirstAndDeletingAGroupKeepsItsMedia() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long older = body(call(HttpMethod.POST, "/api/admin/groups", admin, Map.of("name", "Cũ", "pinned", false))).path("id").asLong();
        long newer = body(call(HttpMethod.POST, "/api/admin/groups", admin, Map.of("name", "Mới", "pinned", false))).path("id").asLong();
        assertEquals(List.of(newer, older), ids(body(call(HttpMethod.GET, "/api/groups", admin, null))));

        call(HttpMethod.PUT, "/api/admin/groups/" + older, admin, Map.of("name", "Cũ", "pinned", true));
        JsonNode groups = body(call(HttpMethod.GET, "/api/groups", (String) login("love").get("cookie"), null));
        assertEquals(List.of(older, newer), ids(groups));
        assertTrue(groups.path(0).path("pinned").asBoolean());

        long m = body(upload(admin, Map.of("groupId", String.valueOf(older)))).path("id").asLong();
        groups = body(call(HttpMethod.GET, "/api/groups", admin, null));
        assertEquals(1, groups.path(0).path("count").asInt());
        assertTrue(groups.path(0).path("coverUrl").asText().endsWith("/t.jpg"));

        assertEquals(200, call(HttpMethod.DELETE, "/api/admin/groups/" + older, admin, null).getStatusCode().value());
        assertEquals(List.of(m), ids(body(call(HttpMethod.GET, "/api/media?ungrouped=true", admin, null))));
    }

    // ---- messages, realtime, settings ----

    @Test
    void messagesArePushedLiveToOtherTabs() throws Exception {
        String admin = (String) login("admin").get("cookie");
        String love = (String) login("love").get("cookie");
        HttpClient client = HttpClient.newHttpClient();
        HttpResponse<java.io.InputStream> stream = client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/events"))
            .header("Cookie", admin).GET().build(), HttpResponse.BodyHandlers.ofInputStream());
        assertEquals(200, stream.statusCode());
        BufferedReader reader = new BufferedReader(new InputStreamReader(stream.body(), StandardCharsets.UTF_8));
        CompletableFuture<String> received = CompletableFuture.supplyAsync(() -> {
            try {
                for (String line; (line = reader.readLine()) != null; ) {
                    if (line.equals("event:message")) return reader.readLine();
                }
                return null;
            } catch (java.io.IOException e) {
                throw new RuntimeException(e);
            }
        });
        Thread.sleep(300);
        JsonNode sent = body(call(HttpMethod.POST, "/api/messages", love, Map.of("body", "Em nhớ anh 💕")));
        assertEquals("love", sent.path("author").asText());
        String data = received.get(10, TimeUnit.SECONDS);
        assertEquals("Em nhớ anh 💕", json.readTree(data.substring(5)).path("body").asText());
        stream.body().close();

        assertEquals("Em nhớ anh 💕", body(call(HttpMethod.GET, "/api/messages", admin, null)).path(0).path("body").asText());
        assertEquals(400, call(HttpMethod.POST, "/api/messages", love, Map.of("body", "   ")).getStatusCode().value());
        assertEquals(400, call(HttpMethod.POST, "/api/messages", love, Map.of("body", "x".repeat(2001))).getStatusCode().value());
    }

    @Test
    void widgetShapeAndLoginBanner() throws Exception {
        String admin = (String) login("admin").get("cookie");
        String love = (String) login("love").get("cookie");
        assertEquals("heart", body(call(HttpMethod.GET, "/api/settings", love, null)).path("widgetShape").asText());
        assertEquals(400, call(HttpMethod.PUT, "/api/admin/settings", admin, Map.of("widgetShape", "<script>")).getStatusCode().value());
        call(HttpMethod.PUT, "/api/admin/settings", admin, Map.of("widgetShape", "star"));
        assertEquals("star", body(call(HttpMethod.GET, "/api/settings", love, null)).path("widgetShape").asText());
        call(HttpMethod.PUT, "/api/admin/settings", admin, Map.of("widgetShape", "auto"));
        assertEquals("auto", body(call(HttpMethod.GET, "/api/settings", love, null)).path("widgetShape").asText());

        JsonNode banner = json.readTree(rest.getForObject("/api/public/login-banner", String.class));
        assertEquals("2018-06-14", banner.path("since").asText());
        assertTrue(banner.path("imageUrl").isNull());
        long id = body(upload(admin, Map.of())).path("id").asLong();
        call(HttpMethod.PUT, "/api/admin/settings", admin, Map.of("bannerMediaId", id));
        banner = json.readTree(rest.getForObject("/api/public/login-banner", String.class));
        assertTrue(banner.path("imageUrl").asText().endsWith("/o.jpg"));
        call(HttpMethod.DELETE, "/api/admin/media/" + id, admin, null);
        assertTrue(json.readTree(rest.getForObject("/api/public/login-banner", String.class)).path("imageUrl").isNull());
    }

    @Test
    void chunkedUploadIsResumableAndChecksEveryChunk() throws Exception {
        String admin = (String) login("admin").get("cookie");
        byte[] big = new byte[2_500_000];
        new java.util.Random(7).nextBytes(big);
        JsonNode s = body(call(HttpMethod.POST, "/api/admin/uploads", admin, Map.of("contentType", "image/png", "size", big.length)));
        String id = s.path("uploadId").asText();
        int chunk = s.path("chunkSize").asInt();
        assertEquals(3, s.path("totalChunks").asInt());
        java.util.function.IntFunction<byte[]> slice = i -> java.util.Arrays.copyOfRange(big, i * chunk, Math.min(big.length, (i + 1) * chunk));

        assertEquals(200, putChunk(admin, id, 2, slice.apply(2)).getStatusCode().value());
        JsonNode st = read(putChunk(admin, id, 0, slice.apply(0)));
        assertEquals("[1]", st.path("missingChunks").toString(), "the browser resumes from what is missing");
        assertEquals("MISSING_CHUNKS", code(complete(admin, id, "image/png", Map.of())));
        assertEquals("CHUNK_SIZE_MISMATCH", code(putChunk(admin, id, 1, new byte[10])));
        assertEquals("CHUNK_SIZE_MISMATCH", code(putChunk(admin, id, 1, new byte[chunk + 1])));
        assertEquals("INVALID_CHUNK", code(putChunk(admin, id, 3, new byte[1])));
        assertEquals(200, putChunk(admin, id, 1, slice.apply(1)).getStatusCode().value());
        assertEquals(200, putChunk(admin, id, 1, slice.apply(1)).getStatusCode().value(), "re-sending a chunk is safe");

        assertEquals(202, complete(admin, id, "image/png", Map.of("caption", "Ảnh lớn")).getStatusCode().value());
        JsonNode m = body(awaitStored(admin, id));
        assertArrayEquals(big, rest.getForEntity(m.path("url").asText(), byte[].class).getBody());
        assertEquals(202, complete(admin, id, "image/png", Map.of()).getStatusCode().value(), "completing twice is harmless");
        assertEquals(1, body(call(HttpMethod.GET, "/api/media", admin, null)).path("items").size(), "and stores once");
        assertEquals(409, putChunk(admin, id, 0, slice.apply(0)).getStatusCode().value());

        assertEquals("FILE_TOO_LARGE", code(call(HttpMethod.POST, "/api/admin/uploads", admin,
            Map.of("contentType", "video/mp4", "size", 2L * 1024 * 1024 * 1024 + 1))));
        assertEquals(200, call(HttpMethod.POST, "/api/admin/uploads", admin,
            Map.of("contentType", "video/mp4", "size", 2L * 1024 * 1024 * 1024)).getStatusCode().value(), "2 GB itself is allowed");
        assertEquals(404, call(HttpMethod.GET, "/api/admin/uploads/nope", admin, null).getStatusCode().value());
        assertEquals("UPLOAD_NOT_FOUND", code(complete(admin, "nope", "image/png", Map.of())));
    }

    @Test
    void largeFileGoesToR2AsMultipart() throws Exception {
        String admin = (String) login("admin").get("cookie");
        call(HttpMethod.PUT, "/api/admin/settings", admin, Map.of("storageProvider", "R2"));
        byte[] video = new byte[11 * 1024 * 1024 + 123];
        new java.util.Random(3).nextBytes(video);
        JsonNode m = body(upload(admin, Map.of("bytes", video, "type", "video/mp4")));
        assertArrayEquals(video, rest.getForEntity(m.path("url").asText(), byte[].class).getBody(), "3 parts reassembled in order");
        HttpHeaders range = new HttpHeaders();
        range.set("Range", "bytes=6000000-6000009");
        ResponseEntity<byte[]> part = rest.exchange(m.path("url").asText(), HttpMethod.GET, new HttpEntity<>(range), byte[].class);
        assertArrayEquals(java.util.Arrays.copyOfRange(video, 6_000_000, 6_000_010), part.getBody());
    }

    // ---- helpers ----

    private static List<String> cached(JsonNode m) {
        return List.of(SITE + m.path("url").asText(), SITE + m.path("thumbUrl").asText());
    }

    @Test
    void bothAccountsLogPeriodDays() throws Exception {
        String admin = (String) login("admin").get("cookie");
        String love = (String) login("love").get("cookie");
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        String earlier = today.minusDays(30).toString();
        assertEquals(List.of(earlier), days(body(call(HttpMethod.POST, "/api/cycle", love, Map.of("day", earlier)))));
        assertEquals(List.of(today.toString(), earlier),
            days(body(call(HttpMethod.POST, "/api/cycle", admin, Map.of("day", today.toString())))));
        assertEquals(2, days(body(call(HttpMethod.POST, "/api/cycle", love, Map.of("day", today.toString())))).size(),
            "the same day twice is one entry");
        for (String bad : List.of(today.plusDays(1).toString(), "2018-06-13", "hôm qua")) {
            assertEquals("INVALID_DAY", code(call(HttpMethod.POST, "/api/cycle", love, Map.of("day", bad))), bad);
        }
        assertEquals("INVALID_DAY", code(call(HttpMethod.DELETE, "/api/cycle/xyz", love, null)));
        assertEquals(List.of(earlier), days(body(call(HttpMethod.DELETE, "/api/cycle/" + today, love, null))));
        assertEquals(List.of(earlier), days(body(call(HttpMethod.GET, "/api/cycle", admin, null))));
        assertEquals(401, call(HttpMethod.GET, "/api/cycle", null, null).getStatusCode().value());
    }

    private static List<String> days(JsonNode cycle) {
        List<String> out = new java.util.ArrayList<>();
        cycle.path("starts").forEach(d -> out.add(d.asText()));
        return out;
    }

    // ---- similar photos ----

    static final long BASE = 0x0F0F_0F0F_0F0F_0F0FL;

    @Test
    void similarRulesGroupBurstsAndCopies() {
        long a = rowAt(0, 4000, 3000), b = rowAt(60_000, 4000, 3000), c = rowAt(86_400_000, 4000, 3000),
            d = rowAt(5_000, 3000, 4000), e = rowAt(90_000_000, 2000, 1500);
        similar.assign(a, BASE);
        similar.assign(b, BASE ^ 0x7FL);
        similar.assign(c, BASE ^ (0x7FL << 20));
        similar.assign(d, BASE);
        similar.assign(e, BASE ^ 0b111L);
        assertEquals(b, label(a));
        assertEquals(b, label(b));
        assertEquals(b, label(e));
        assertNull(label(c));
        assertNull(label(d));
    }

    @Test
    void negativeHashesMatch() {
        long a = rowAt(0, 100, 100), b = rowAt(1, 100, 100);
        similar.assign(a, Long.MIN_VALUE | 0x55L);
        similar.assign(b, Long.MIN_VALUE | 0x54L);
        assertEquals(b, label(a));
    }

    @Test
    void aPhotoIsGroupedOnce() {
        long a = rowAt(0, 100, 100);
        similar.assign(a, BASE);
        similar.assign(a, 0);
        assertEquals(BASE, dhash(a));
    }

    @Test
    void zeroNeverMatches() {
        long a = rowAt(0, 100, 100), b = rowAt(1, 100, 100);
        similar.assign(a, 0);
        similar.assign(b, 0);
        assertNull(label(a));
        assertNull(label(b));
        assertEquals(0L, dhash(b));
    }

    @Test
    void uploadFingerprintsTheThumbnail() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long a = body(upload(admin, shot(TestImages.scene(7, 480, 360, 0, .9f), "1000"))).path("id").asLong();
        JsonNode b = body(upload(admin, shot(TestImages.scene(7, 480, 360, 0, .6f), "2000")));
        assertEquals(b.path("id").asLong(), b.path("similarGroup").asLong());
        assertEquals(label(a), b.path("similarGroup").asLong());
        assertEquals(1, b.path("similarCount").asInt());
    }

    @Test
    void photosWithoutWidthAreNeverFingerprinted() throws Exception {
        String admin = (String) login("admin").get("cookie");
        byte[] heart = TestImages.scene(9, 240, 240, 0, .9f);
        long a = body(upload(admin, Map.of("thumb", heart, "takenAt", "1000"))).path("id").asLong();
        long b = body(upload(admin, Map.of("thumb", heart, "takenAt", "2000"))).path("id").asLong();
        assertNull(dhash(a));
        assertNull(label(b));
    }

    @Test
    void parallelUploadsOfOneShotShareAGroup() {
        String admin = (String) login("admin").get("cookie");
        HUB.commitDelayMs = 200;
        String first = sendOnly(admin, "shot-1".getBytes(), shot(TestImages.scene(11, 480, 360, 0, .9f), "1000"));
        String second = sendOnly(admin, "shot-2".getBytes(), shot(TestImages.scene(11, 480, 360, 0, .8f), "1500"));
        long a = read(awaitStored(admin, first)).path("id").asLong();
        long b = read(awaitStored(admin, second)).path("id").asLong();
        assertNotNull(label(a));
        assertEquals(label(a), label(b));
    }

    @Test
    void feedFoldsGroupsAndListsMembers() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long a = rowAt(1000, 100, 100), b = rowAt(2000, 100, 100), c = rowAt(3000, 100, 100);
        similar.assign(a, BASE);
        similar.assign(b, BASE ^ 1);
        similar.assign(c, ~BASE);
        assertEquals(List.of(c, b), ids(feed(admin, "")));
        assertEquals(2, item(feed(admin, ""), b).path("similarCount").asInt());
        assertEquals(1, item(feed(admin, ""), c).path("similarCount").asInt());
        assertEquals(List.of(b, a), ids(feed(admin, "similarGroup=" + label(b))));
        assertEquals(List.of(b), ids(feed(admin, "similar=true")));
    }

    @Test
    void foldIsPerList() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long g = body(call(HttpMethod.POST, "/api/admin/groups", admin, Map.of("name", "Biển", "pinned", false))).path("id").asLong();
        long a = rowAt(1000, 100, 100), b = rowAt(2000, 100, 100);
        jdbc.sql("UPDATE media SET group_id = ? WHERE id = ?").params(g, a).update();
        similar.assign(a, BASE);
        similar.assign(b, BASE ^ 1);
        assertEquals(2, item(feed(admin, ""), b).path("similarCount").asInt());
        assertEquals(List.of(a), ids(feed(admin, "groupId=" + g)));
        assertEquals(1, item(feed(admin, "groupId=" + g), a).path("similarCount").asInt());
        assertEquals(1, item(feed(admin, "ungrouped=true"), b).path("similarCount").asInt());
        assertEquals(List.of(a), ids(feed(admin, "groupId=" + g + "&similarGroup=" + label(a))));
    }

    @Test
    void foldHoldsAcrossPages() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long a = rowAt(1000, 100, 100), c = rowAt(2000, 100, 100), b = rowAt(3000, 100, 100);
        similar.assign(a, BASE);
        similar.assign(c, ~BASE);
        similar.assign(b, BASE ^ 1);
        List<Long> seen = new java.util.ArrayList<>();
        String cursor = "";
        do {
            JsonNode page = feed(admin, "limit=1" + (cursor.isEmpty() ? "" : "&cursor=" + cursor));
            seen.addAll(ids(page));
            cursor = page.path("nextCursor").isNull() ? "" : page.path("nextCursor").asText();
        } while (!cursor.isEmpty());
        assertEquals(List.of(b, c), seen);
    }

    @Test
    void notSimilarSplitsAndLabelsNeverRepeat() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long a = rowAt(0, 100, 100), b = rowAt(1, 100, 100);
        similar.assign(a, BASE);
        similar.assign(b, BASE ^ 1);
        JsonNode r = body(call(HttpMethod.POST, "/api/admin/media/" + b + "/not-similar", admin, null));
        assertTrue(r.path("similarGroup").isNull());
        assertEquals(b, label(a));
        long c = rowAt(2, 100, 100);
        similar.assign(c, BASE ^ 1);
        assertEquals(c, label(b));
        assertEquals(c, label(c));
        assertEquals(b, label(a));
    }

    @Test
    void viewerCannotSplit() {
        long a = rowAt(0, 100, 100);
        String love = (String) login("love").get("cookie");
        assertEquals(403, call(HttpMethod.POST, "/api/admin/media/" + a + "/not-similar", love, null).getStatusCode().value());
        String admin = (String) login("admin").get("cookie");
        assertEquals(404, call(HttpMethod.POST, "/api/admin/media/" + (a + 1000) + "/not-similar", admin, null).getStatusCode().value());
    }

    @Test
    void backfillGroupsOldPhotos() throws Exception {
        String admin = (String) login("admin").get("cookie");
        long a = body(upload(admin, shot(TestImages.scene(21, 480, 360, 0, .9f), "1000"))).path("id").asLong();
        long b = body(upload(admin, shot(TestImages.scene(21, 480, 360, 0, .6f), "9000000"))).path("id").asLong();
        long gone = rowAt(5000, 4000, 3000);
        jdbc.sql("UPDATE media SET dhash = NULL, similar_group = NULL").update();
        // The scheduled round may run alongside; either one fingerprints these rows.
        similar.backfillRound();
        assertNotNull(label(a));
        assertEquals(label(a), label(b));
        assertEquals(0L, dhash(gone));
        assertEquals(0, similar.backfillRound());
    }

    private JsonNode feed(String cookie, String query) throws Exception {
        return body(call(HttpMethod.GET, "/api/media?" + query, cookie, null));
    }

    private static JsonNode item(JsonNode page, long id) {
        for (JsonNode m : page.path("items")) if (m.path("id").asLong() == id) return m;
        return fail("no item " + id);
    }

    private static Map<String, Object> shot(byte[] thumb, String takenAt) {
        return Map.of("thumb", thumb, "width", "4000", "height", "3000", "takenAt", takenAt);
    }

    /** An image row written straight to the table, for rules that need exact hashes. */
    private long rowAt(long takenAtMs, int w, int h) {
        String k = "x/" + UUID.randomUUID();
        var keys = new GeneratedKeyHolder();
        jdbc.sql("INSERT INTO media (kind, provider, object_key, thumb_key, content_type, size_bytes, width, height, taken_at, "
                + "created_at, created_by) VALUES ('IMAGE', 'HUGGING_FACE', ?, ?, 'image/jpeg', 1, ?, ?, ?, ?, "
                + "(SELECT id FROM users WHERE username = 'admin'))")
            .params(k + ".jpg", k + "_thumb.jpg", w, h, Utc.db(Instant.ofEpochMilli(takenAtMs)), Utc.now()).update(keys);
        return keys.getKey().longValue();
    }

    private Long label(long id) {
        return jdbc.sql("SELECT similar_group FROM media WHERE id = ?").param(id).query(Long.class).optional().orElse(null);
    }

    private Long dhash(long id) {
        return jdbc.sql("SELECT dhash FROM media WHERE id = ?").param(id).query(Long.class).optional().orElse(null);
    }

    private Map<String, Object> login(String user) {
        ResponseEntity<Map> r = rest.postForEntity("/api/auth/login", Map.of("username", user, "password", "14062018"), Map.class);
        assertEquals(200, r.getStatusCode().value());
        String cookie = r.getHeaders().getFirst(HttpHeaders.SET_COOKIE).split(";")[0];
        Map<String, Object> m = new java.util.HashMap<>(r.getBody());
        m.put("cookie", cookie);
        return m;
    }

    private ResponseEntity<String> loginWith(String user, String password) {
        return rest.postForEntity("/api/auth/login", Map.of("username", user, "password", password), String.class);
    }

    private ResponseEntity<String> changePassword(String cookie, String current, String next) {
        return call(HttpMethod.PUT, "/api/auth/password", cookie, Map.of("currentPassword", current, "newPassword", next));
    }

    private ResponseEntity<String> resetPassword(String cookie, String username, String next) {
        return call(HttpMethod.PUT, "/api/admin/users/" + username + "/password", cookie, Map.of("newPassword", next));
    }

    private ResponseEntity<String> deleteMany(String cookie, List<Long> ids) {
        return call(HttpMethod.POST, "/api/admin/media/delete", cookie, Map.of("ids", ids));
    }

    private ResponseEntity<String> purge(String cookie, List<Long> ids) {
        return call(HttpMethod.POST, "/api/admin/trash/purge", cookie, Map.of("ids", ids));
    }

    /** A session token as the service signed it before V2, without the "sv" claim. */
    private static String legacyToken(long id, String username, String role, String name) {
        return Jwts.builder().subject(String.valueOf(id)).claim("u", username).claim("r", role).claim("n", name)
            .expiration(new java.util.Date(System.currentTimeMillis() + 600_000))
            .signWith(Keys.hmacShaKeyFor(JWT_SECRET.getBytes(StandardCharsets.UTF_8))).compact();
    }

    private ResponseEntity<String> call(HttpMethod method, String path, String cookie, Object body) {
        HttpHeaders h = new HttpHeaders();
        if (cookie != null) h.set("Cookie", cookie);
        h.setContentType(MediaType.APPLICATION_JSON);
        return rest.exchange(path, method, new HttpEntity<>(body, h), String.class);
    }

    /** The browser's flow: create a session, PUT the chunks, complete with the thumbnail, poll until stored. */
    private ResponseEntity<String> upload(String cookie, Map<String, Object> o) {
        byte[] bytes = (byte[]) o.getOrDefault("bytes", "photo".getBytes());
        String type = (String) o.getOrDefault("type", "image/jpeg");
        ResponseEntity<String> created = call(HttpMethod.POST, "/api/admin/uploads", cookie, Map.of("contentType", type, "size", bytes.length));
        if (created.getStatusCode().value() != 200) return created;
        JsonNode session = read(created);
        String id = session.path("uploadId").asText();
        int chunk = session.path("chunkSize").asInt();
        for (int i = 0; i * chunk < bytes.length; i++) {
            ResponseEntity<String> r = putChunk(cookie, id, i, java.util.Arrays.copyOfRange(bytes, i * chunk, Math.min(bytes.length, (i + 1) * chunk)));
            if (r.getStatusCode().value() != 200) return r;
        }
        ResponseEntity<String> done = complete(cookie, id, type, o);
        if (done.getStatusCode().value() != 202) return done;
        return awaitStored(cookie, id);
    }

    /** The browser's flow up to "complete", without waiting for the store; returns the upload id. */
    private String sendOnly(String cookie, byte[] bytes) {
        return sendOnly(cookie, bytes, Map.of());
    }

    private String sendOnly(String cookie, byte[] bytes, Map<String, Object> o) {
        String id = read(call(HttpMethod.POST, "/api/admin/uploads", cookie, Map.of("contentType", "image/jpeg", "size", bytes.length)))
            .path("uploadId").asText();
        assertEquals(200, putChunk(cookie, id, 0, bytes).getStatusCode().value());
        assertEquals(202, complete(cookie, id, "image/jpeg", o).getStatusCode().value());
        return id;
    }

    private ResponseEntity<String> putChunk(String cookie, String id, int index, byte[] data) {
        HttpHeaders h = new HttpHeaders();
        h.set("Cookie", cookie);
        h.setContentType(MediaType.APPLICATION_OCTET_STREAM);
        return rest.exchange("/api/admin/uploads/" + id + "/chunks/" + index, HttpMethod.PUT, new HttpEntity<>(data, h), String.class);
    }

    private ResponseEntity<String> complete(String cookie, String id, String type, Map<String, Object> o) {
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("thumb", part((byte[]) o.getOrDefault("thumb", "thumb".getBytes()), "t.jpg", (String) o.getOrDefault("thumbType", "image/jpeg")));
        for (String k : List.of("caption", "groupId", "takenAt", "width", "height")) if (o.containsKey(k)) form.add(k, o.get(k));
        HttpHeaders h = new HttpHeaders();
        h.set("Cookie", cookie);
        h.setContentType(MediaType.MULTIPART_FORM_DATA);
        return rest.exchange("/api/admin/uploads/" + id + "/complete", HttpMethod.POST, new HttpEntity<>(form, h), String.class);
    }

    /** Returns the stored media as a 200, or the failure as a 502 carrying the session's error. */
    private ResponseEntity<String> awaitStored(String cookie, String id) {
        for (int i = 0; i < 200; i++) {
            JsonNode st = read(call(HttpMethod.GET, "/api/admin/uploads/" + id, cookie, null));
            switch (st.path("state").asText()) {
                case "DONE" -> {
                    return ResponseEntity.ok(st.path("media").toString());
                }
                case "FAILED" -> {
                    return ResponseEntity.status(502).body("{\"code\":\"STORE_FAILED\",\"message\":" + st.path("error") + "}");
                }
                default -> sleep(50);
            }
        }
        return fail("upload was not stored in time");
    }

    private JsonNode read(ResponseEntity<String> r) {
        try {
            return json.readTree(r.getBody());
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static HttpEntity<ByteArrayResource> part(byte[] bytes, String name, String type) {
        HttpHeaders h = new HttpHeaders();
        h.setContentType(MediaType.parseMediaType(type));
        return new HttpEntity<>(new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return name;
            }
        }, h);
    }

    private JsonNode body(ResponseEntity<String> r) throws Exception {
        assertEquals(200, r.getStatusCode().value(), r.getBody());
        return json.readTree(r.getBody());
    }

    private String code(ResponseEntity<String> r) {
        try {
            return json.readTree(r.getBody()).path("code").asText();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static List<Long> ids(JsonNode node) {
        JsonNode arr = node.has("items") ? node.path("items") : node;
        List<Long> out = new java.util.ArrayList<>();
        arr.forEach(n -> out.add(n.path("id").asLong()));
        return out;
    }
}

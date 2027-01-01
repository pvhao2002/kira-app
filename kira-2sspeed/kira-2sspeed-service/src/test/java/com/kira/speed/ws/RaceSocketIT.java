package com.kira.speed.ws;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

import java.io.IOException;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Real sockets against the real service, on a clock that runs ten times as fast. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Timeout(60)
class RaceSocketIT {
    private static final int HURRY = 10;
    private static final ObjectMapper JSON = new ObjectMapper();

    @TestConfiguration
    static class FastClock {
        @Bean
        @Primary
        LongSupplier fastClock() {
            long start = System.nanoTime();
            return () -> 1_000_000 + (System.nanoTime() - start) / 1_000_000 * HURRY;
        }
    }

    @Value("${local.server.port}")
    int port;

    private final HttpClient http = HttpClient.newHttpClient();
    private final List<Tab> tabs = new ArrayList<>();

    /** A browser tab, as far as the server can tell. */
    private final class Tab implements WebSocket.Listener {
        final BlockingQueue<JsonNode> texts = new LinkedBlockingQueue<>();
        final BlockingQueue<ByteBuffer> frames = new LinkedBlockingQueue<>();
        final CompletableFuture<String> closed = new CompletableFuture<>();
        private final StringBuilder part = new StringBuilder();
        final WebSocket socket;

        Tab(String name) {
            this("http://localhost:4212", name);
        }

        Tab(String origin, String name) {
            socket = http.newWebSocketBuilder().header("Origin", origin)
                    .buildAsync(URI.create("ws://localhost:" + port + "/ws"), this).join();
            tabs.add(this);
            say("{\"t\":\"hello\",\"name\":\"" + name + "\",\"look\":[0,1,2,3,4,5,1]}");
        }

        void say(String json) {
            socket.sendText(json, true).join();
        }

        JsonNode hear(String type) throws InterruptedException {
            for (JsonNode m; (m = texts.poll(15, TimeUnit.SECONDS)) != null; ) {
                if (m.get("t").asText().equals(type)) return m;
            }
            throw new AssertionError("no " + type);
        }

        void drive(double progress) {
            ByteBuffer b = ByteBuffer.allocate(36).order(ByteOrder.LITTLE_ENDIAN);
            b.put((byte) 1).position(4);
            b.putFloat(0).putFloat(5).putFloat(0).putFloat(7).putFloat(40).putFloat(0).putFloat(0).putFloat((float) progress);
            // A plain big-endian view: the JDK client swaps the bytes of a little-endian buffer while masking it.
            socket.sendBinary(ByteBuffer.wrap(b.array()), true).join();
        }

        @Override
        public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
            part.append(data);
            if (last) {
                try {
                    texts.add(JSON.readTree(part.toString()));
                } catch (IOException e) {
                    throw new AssertionError(e);
                }
                part.setLength(0);
            }
            ws.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onBinary(WebSocket ws, ByteBuffer data, boolean last) {
            ByteBuffer copy = ByteBuffer.allocate(data.remaining()).order(ByteOrder.LITTLE_ENDIAN);
            frames.add(copy.put(data).flip());
            ws.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket ws, int code, String reason) {
            closed.complete(code + " " + reason);
            return null;
        }
    }

    @AfterEach
    void closeTabs() {
        tabs.forEach(t -> t.socket.abort());
    }

    @Test
    void twoPlayersRaceFromLobbyToResult() throws Exception {
        Tab a = new Tab("Hào");
        a.say("{\"t\":\"create\",\"map\":0,\"laps\":1}");
        JsonNode joined = a.hear("joined");
        Tab b = new Tab("Bạn");
        b.say("{\"t\":\"join\",\"room\":\"" + joined.get("room").asText() + "\"}");
        assertEquals(1, b.hear("joined").get("slot").asInt());
        JsonNode room = b.hear("room");
        assertEquals("Hào", room.at("/seats/0/name").asText());
        assertEquals("[0,1,2,3,4,5,1]", room.at("/seats/0/look").toString());

        b.say("{\"t\":\"ready\",\"on\":true}");
        a.say("{\"t\":\"start\"}");
        int race = a.hear("load").get("race").asInt();
        b.hear("load");
        a.say("{\"t\":\"loaded\",\"race\":" + race + "}");
        b.say("{\"t\":\"loaded\",\"race\":" + race + "}");
        long startAt = a.hear("go").get("startAt").asLong();
        assertEquals(startAt, b.hear("go").get("startAt").asLong());

        a.say("{\"t\":\"ping\",\"c\":12.5}");
        JsonNode pong = a.hear("pong");
        assertEquals(12.5, pong.get("c").asDouble());
        long wait = startAt - pong.get("s").asLong();
        assertTrue(wait > 0 && wait <= 4500, "GO is ahead by " + wait);
        Thread.sleep(wait / HURRY + 20);

        long ms = 0;
        while (ms < 16_000) {
            a.say("{\"t\":\"ping\",\"c\":0}");
            ms = a.hear("pong").get("s").asLong() - startAt;
            a.drive(ms / 15_500.0);
            b.drive(ms / 16_000.0 * 0.5);
            Thread.sleep(20);
        }
        ByteBuffer frame = b.frames.poll(5, TimeUnit.SECONDS);
        assertNotNull(frame);
        assertEquals(2, frame.get(0));
        assertEquals(5f, frame.getFloat(4 + 8));

        a.say("{\"t\":\"fin\",\"race\":" + race + ",\"ms\":" + ms + "}");
        assertEquals(ms, b.hear("fin").get("ms").asLong());
        JsonNode result = b.hear("result"); // the slower one runs out of time
        assertEquals(result, a.hear("result"));
        assertEquals("Hào", result.at("/rows/0/name").asText());
        assertEquals(ms, result.at("/rows/0/ms").asLong());
        assertTrue(result.at("/rows/1/ms").isNull());
    }

    @Test
    void aDroppedConnectionTakesItsSeatBack() throws Exception {
        Tab a = new Tab("Hào");
        a.say("{\"t\":\"create\",\"map\":2,\"laps\":3}");
        JsonNode seat = a.hear("joined");
        a.socket.abort();
        Tab again = new Tab("Hào");
        again.say("{\"t\":\"back\",\"room\":\"" + seat.get("room").asText() + "\",\"key\":\"" + seat.get("key").asText() + "\"}");
        assertEquals(seat.get("slot"), again.hear("joined").get("slot"));
        assertEquals(1, again.hear("room").get("seats").size());
    }

    @Test
    void twoFriendsFindEachOtherToTalk() throws Exception {
        Tab a = new Tab("Hào");
        a.say("{\"t\":\"create\",\"map\":0,\"laps\":1}");
        Tab b = new Tab("Bạn");
        b.say("{\"t\":\"join\",\"room\":\"" + a.hear("joined").get("room").asText() + "\"}");
        b.hear("joined");
        for (Tab t : List.of(a, b)) {
            t.say("{\"t\":\"voice\",\"on\":true}");
            JsonNode server = t.hear("ice").at("/servers/0");
            assertTrue(server.at("/urls/0").asText().startsWith("stun:"));
            assertFalse(server.has("credential"));
        }
        // As long as a browser with many network cards makes it.
        String sdp = "v=0 " + "x".repeat(5_900);
        a.say("{\"t\":\"signal\",\"to\":1,\"kind\":\"offer\",\"sdp\":\"" + sdp + "\"}");
        JsonNode heard = b.hear("signal");
        assertEquals(0, heard.get("from").asInt());
        assertEquals("offer", heard.get("kind").asText());
        assertEquals(sdp, heard.get("sdp").asText());
    }

    @Test
    void aPassengerIsDrivenByAnotherPlayer() throws Exception {
        Tab driver = new Tab("Hào");
        Tab guest = new Tab("Trâm");
        driver.say("{\"t\":\"ride-on\",\"map\":2,\"wheels\":2}");
        guest.say("{\"t\":\"ride-want\",\"map\":2,\"wheels\":2,\"from\":0,\"to\":1}");
        JsonNode offer = driver.hear("ride-offer");
        assertEquals("Trâm", offer.get("name").asText());
        guest.hear("ride-ask");
        driver.say("{\"t\":\"ride-take\",\"id\":" + offer.get("id") + ",\"yes\":true}");
        assertEquals("Hào", guest.hear("ride-go").get("name").asText());
        assertEquals("Trâm", driver.hear("ride-go").get("name").asText());
        driver.drive(0.1);
        assertEquals(40, guest.frames.poll(15, TimeUnit.SECONDS).remaining());
        guest.say("{\"t\":\"ride-say\",\"n\":8}");
        assertEquals(8, driver.hear("ride-say").get("n").asInt());
        for (int n = 1; n <= 4; n++) {
            driver.say("{\"t\":\"ride-step\",\"n\":" + n + "}");
            assertEquals(n, guest.hear("ride-step").get("n").asInt());
        }
        guest.say("{\"t\":\"ride-rate\",\"stars\":5}");
        assertEquals(5, driver.hear("ride-rate").get("stars").asInt());
    }

    @Test
    void nonsenseDoesNotDisturbAnyone() throws Exception {
        Tab a = new Tab("Hào");
        for (String bad : List.of("", "{", "[]", "null", "7", "{}", "{\"t\":5}", "{\"t\":\"rm -rf\"}", "{\"t\":\"create\"}",
                "{\"t\":\"create\",\"map\":\"x\",\"laps\":[]}", "{\"t\":\"create\",\"laps\":2}", "{\"t\":\"create\",\"map\":\"x\",\"laps\":2}", "{\"t\":\"join\"}", "{\"t\":\"back\"}", "{\"t\":\"fin\"}",
                "{\"t\":\"look\",\"look\":{\"a\":1}}", "{\"t\":\"look\",\"look\":[1,2,\"x\",null,5,6,1]}")) {
            a.say(bad);
        }
        a.socket.sendBinary(ByteBuffer.wrap(new byte[5]), true).join();
        a.say("{\"t\":\"create\",\"map\":1,\"laps\":2}");
        String room = a.hear("joined").get("room").asText();

        Tab loud = new Tab("Ồn");
        loud.say("{\"t\":\"hello\",\"name\":\"" + "x".repeat(9000) + "\"}");
        assertTrue(loud.closed.get(10, TimeUnit.SECONDS).startsWith("1009"), "too big");
        Tab b = new Tab("Bạn");
        b.say("{\"t\":\"join\",\"room\":\"" + room + "\"}");
        assertEquals(2, b.hear("room").get("seats").size());
        assertFalse(a.closed.isDone());
    }

    @Test
    void aFloodIsCutOff() throws Exception {
        Tab a = new Tab("Hào");
        try {
            for (int i = 0; i < 5000 && !a.closed.isDone(); i++) a.say("{\"t\":\"ping\",\"c\":1}");
        } catch (CompletionException expected) {
            // closed while writing
        }
        assertEquals("4000 flood", a.closed.get(10, TimeUnit.SECONDS));
    }

    @Test
    void otherSitesCannotConnect() {
        assertThrows(CompletionException.class, () -> new Tab("https://evil.example", "x"));
        assertThrows(CompletionException.class, () -> new Tab("https://kira.id.vn.evil.example", "x"));
        assertNotNull(new Tab("https://2s.kira.id.vn", "x").socket);
    }

    @Test
    void framesAreNotCompressed() throws Exception {
        try (Socket raw = new Socket("localhost", port)) {
            raw.getOutputStream().write(("""
                    GET /ws HTTP/1.1\r
                    Host: localhost:%d\r
                    Origin: http://localhost:4212\r
                    Connection: Upgrade\r
                    Upgrade: websocket\r
                    Sec-WebSocket-Version: 13\r
                    Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r
                    Sec-WebSocket-Extensions: permessage-deflate\r
                    \r
                    """.formatted(port)).getBytes(StandardCharsets.US_ASCII));
            var headers = new StringBuilder();
            while (headers.indexOf("\r\n\r\n") < 0) headers.append((char) raw.getInputStream().read());
            assertTrue(headers.toString().startsWith("HTTP/1.1 101"), headers.toString());
            assertFalse(headers.toString().toLowerCase().contains("permessage-deflate"));
        }
    }

    @Test
    void healthIsUp() throws Exception {
        HttpResponse<String> health = http.send(HttpRequest.newBuilder(
                URI.create("http://localhost:" + port + "/actuator/health")).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals("{\"status\":\"UP\"}", health.body());
    }
}

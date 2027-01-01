package com.kira.speed.ws;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.speed.race.Messages.Server;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RelayTest {
    private static final List<Server> STUN = List.of(new Server(List.of("stun:stun.cloudflare.com:3478"), null, null));
    private static final String ANSWER = """
            {"iceServers":[{"urls":["stun:s:3478","stun:s:53"]},
             {"urls":["turn:t:3478?transport=udp","turn:t:53?transport=udp","turns:t:443?transport=tcp"],"username":"u","credential":"c"}]}""";

    private HttpServer cloud;
    private String asked;
    private String key;
    private int status = 201;
    private long now = 1_000_000;

    @BeforeEach
    void start() throws IOException {
        cloud = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        cloud.createContext("/", e -> {
            asked = e.getRequestMethod() + " " + e.getRequestURI() + " " + new String(e.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            key = e.getRequestHeaders().getFirst("Authorization");
            byte[] body = ANSWER.getBytes(StandardCharsets.UTF_8);
            e.sendResponseHeaders(status, body.length);
            e.getResponseBody().write(body);
            e.close();
        });
        cloud.start();
    }

    @AfterEach
    void stop() {
        cloud.stop(0);
    }

    private Relay relay(String id, String token) {
        return new Relay("http://localhost:" + cloud.getAddress().getPort(), id, token, new ObjectMapper(), () -> now);
    }

    @Test
    void withoutAKeyPeopleFindEachOtherOnTheirOwn() {
        Relay relay = relay("", "");
        assertFalse(relay.refresh());
        assertEquals(STUN, relay.servers());
        assertEquals(null, asked);
    }

    @Test
    void withAKeyItHandsOutWhatTheProviderGives() {
        Relay relay = relay("id1", "k1secret");
        assertTrue(relay.refresh());
        assertEquals("POST /v1/turn/keys/id1/credentials/generate-ice-servers {\"ttl\":86400}", asked);
        assertEquals("Bearer k1secret", key);
        // Browsers refuse port 53, and wait for it.
        assertEquals(List.of(new Server(List.of("stun:s:3478"), null, null),
                new Server(List.of("turn:t:3478?transport=udp", "turns:t:443?transport=tcp"), "u", "c")), relay.servers());
    }

    @Test
    void keepsWhatItHasWhileItIsGood() {
        Relay relay = relay("id1", "k1secret");
        relay.refresh();
        status = 500;
        assertFalse(relay.refresh());
        assertEquals(2, relay.servers().size());
        now += 86_400_000;
        assertEquals(STUN, relay.servers());
    }
}

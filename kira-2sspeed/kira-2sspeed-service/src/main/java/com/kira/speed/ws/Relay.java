package com.kira.speed.ws;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.speed.race.Messages.Server;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.function.LongSupplier;

/**
 * Where browsers that want to talk ask for their own address, and for somebody to carry their voices when no way leads
 * from one to the other. Carrying is done by Cloudflare, with a key of ours, so that neither the bandwidth nor the address
 * of this host is needed. Without a key only the first part is there, which is enough for most.
 */
@Component
class Relay {
    private static final Logger log = LoggerFactory.getLogger(Relay.class);
    private static final List<Server> STUN = List.of(new Server(List.of("stun:stun.cloudflare.com:3478"), null, null));
    /** Seconds the names and passwords are good for. They are asked for anew long before. */
    private static final int TTL = 86_400;
    private static final Duration FRESH = Duration.ofHours(6);
    private static final Duration AGAIN = Duration.ofMinutes(5);

    private record Given(List<Server> servers, long until) {
    }

    private final String site;
    private final String id;
    private final String token;
    private final ObjectMapper json;
    private final LongSupplier clock;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private volatile Given given = new Given(STUN, 0);
    private Thread keeper;

    Relay(@Value("${app.turn.site}") String site, @Value("${app.turn.key-id}") String id, @Value("${app.turn.key-token}") String token,
          ObjectMapper json, LongSupplier clock) {
        this.site = site;
        this.id = id;
        this.token = token;
        this.json = json;
        this.clock = clock;
    }

    @PostConstruct
    void start() {
        if (off()) return;
        keeper = Thread.ofVirtual().name("relay").start(() -> {
            try {
                while (true) Thread.sleep(refresh() ? FRESH : AGAIN);
            } catch (InterruptedException e) {
                // the service ends
            }
        });
    }

    @PreDestroy
    void stop() {
        if (keeper != null) keeper.interrupt();
    }

    private boolean off() {
        return id.isBlank() || token.isBlank();
    }

    /** As they are now; never waits. */
    List<Server> servers() {
        Given g = given;
        return clock.getAsLong() < g.until ? g.servers : STUN;
    }

    /** True if there are new ones. */
    boolean refresh() {
        if (off()) return false;
        try {
            HttpRequest ask = HttpRequest.newBuilder(URI.create(site + "/v1/turn/keys/" + id + "/credentials/generate-ice-servers"))
                    .timeout(Duration.ofSeconds(10)).header("Authorization", "Bearer " + token).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"ttl\":" + TTL + "}")).build();
            HttpResponse<String> answer = http.send(ask, HttpResponse.BodyHandlers.ofString());
            List<Server> servers = answer.statusCode() == 201 ? read(json.readTree(answer.body())) : List.of();
            if (servers.isEmpty()) {
                log.warn("No relay for voices: status {}", answer.statusCode());
                return false;
            }
            given = new Given(servers, clock.getAsLong() + (TTL - 3_600) * 1_000L);
            return true;
        } catch (IOException | IllegalArgumentException e) {
            // Neither the address, which holds the key, nor the answer.
            log.warn("No relay for voices: {}", e.getClass().getSimpleName());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return false;
    }

    /** Browsers do not open port 53, and lose time with it. */
    private static List<Server> read(JsonNode answer) {
        List<Server> servers = new ArrayList<>();
        for (JsonNode one : answer.path("iceServers")) {
            List<String> urls = new ArrayList<>();
            for (JsonNode url : one.path("urls")) if (!url.asText().matches(".*:53(\\?.*)?")) urls.add(url.asText());
            if (!urls.isEmpty()) servers.add(new Server(urls, one.path("username").textValue(), one.path("credential").textValue()));
        }
        return servers;
    }
}

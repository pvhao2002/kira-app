package com.kira.speed.ws;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.speed.race.Player;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Turns socket traffic into calls on the game loop. The protocol is in {@code docs/protocol.md}. */
@Component
class RaceSocket extends AbstractWebSocketHandler {
    private static final int MAX_TEXT = 8192;
    private static final int MAX_BINARY = 64;
    private static final double MESSAGES_PER_SECOND = 60;
    private static final double BURST = 120;
    private static final long SILENCE_NANOS = 45_000_000_000L;

    /** What belongs to one open socket. */
    private static final class Link {
        final Outbox outbox;
        /** Set and used on the game loop only. */
        Player player;
        volatile long heardAt = System.nanoTime();
        private double tokens = BURST;

        Link(Outbox outbox) {
            this.outbox = outbox;
        }

        /** False once the other side talks too much. Called for one message at a time. */
        boolean accept() {
            long now = System.nanoTime();
            tokens = Math.min(BURST, tokens + (now - heardAt) / 1e9 * MESSAGES_PER_SECOND);
            heardAt = now;
            return --tokens >= 0;
        }
    }

    private final GameLoop loop;
    private final ObjectMapper json;
    private final Relay relay;
    private final Map<String, Link> links = new ConcurrentHashMap<>();

    RaceSocket(GameLoop loop, ObjectMapper json, Relay relay) {
        this.loop = loop;
        this.json = json;
        this.relay = relay;
        loop.every(5_000, this::closeSilent);
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        session.setTextMessageSizeLimit(MAX_TEXT);
        session.setBinaryMessageSizeLimit(MAX_BINARY);
        Link link = new Link(new Outbox(new Outbox.Sink() {
            @Override
            public void text(Object message) throws IOException {
                session.sendMessage(new TextMessage(json.writeValueAsBytes(message)));
            }

            @Override
            public void binary(byte[] frame) throws IOException {
                session.sendMessage(new BinaryMessage(frame));
            }

            @Override
            public void close(String reason) {
                try {
                    session.close(new CloseStatus(4000, reason));
                } catch (IOException e) {
                    // already gone
                }
            }
        }));
        links.put(session.getId(), link);
        loop.run(rooms -> link.player = rooms.connect(link.outbox));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Link link = links.remove(session.getId());
        if (link == null) return;
        link.outbox.stop();
        loop.run(rooms -> rooms.disconnect(link.player));
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        Link link = heard(session);
        if (link == null) return;
        byte[] frame = new byte[message.getPayloadLength()];
        message.getPayload().get(frame);
        loop.run(rooms -> rooms.state(link.player, frame));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Link link = heard(session);
        if (link == null) return;
        JsonNode m;
        try {
            m = json.readTree(message.getPayload());
        } catch (JsonProcessingException e) {
            return;
        }
        switch (m.path("t").asText()) {
            case "hello" -> loop.run(rooms -> rooms.hello(link.player, text(m, "name"), look(m)));
            case "look" -> loop.run(rooms -> rooms.look(link.player, look(m)));
            case "quick" -> loop.run(rooms -> rooms.quick(link.player));
            case "create" -> loop.run(rooms -> rooms.create(link.player, number(m, "map"), number(m, "laps"), text(m, "mode"), m.path("rain").asBoolean(), m.has("cup") ? number(m, "cup") : 1));
            case "join" -> loop.run(rooms -> rooms.join(link.player, text(m, "room")));
            case "back" -> loop.run(rooms -> rooms.back(link.player, text(m, "room"), text(m, "key")));
            case "leave" -> loop.run(rooms -> rooms.leave(link.player));
            case "choose" -> loop.run(rooms -> rooms.choose(link.player, number(m, "map"), number(m, "laps"), text(m, "mode"), m.path("rain").asBoolean(), m.has("cup") ? number(m, "cup") : 1));
            case "ready" -> loop.run(rooms -> rooms.ready(link.player, m.path("on").asBoolean()));
            case "team" -> loop.run(rooms -> rooms.team(link.player, number(m, "to")));
            case "emote" -> loop.run(rooms -> rooms.emote(link.player, number(m, "n")));
            case "voice" -> loop.run(rooms -> rooms.voice(link.player, m.path("on").asBoolean(), relay.servers()));
            case "signal" -> loop.run(rooms -> rooms.signal(link.player, number(m, "to"), text(m, "kind"), text(m, "sdp")));
            case "start" -> loop.run(rooms -> rooms.start(link.player));
            case "loaded" -> loop.run(rooms -> rooms.loaded(link.player, number(m, "race")));
            case "use" -> loop.run(rooms -> rooms.use(link.player, number(m, "race"), number(m, "item"), number(m, "to"), m.path("s").asDouble(Double.NaN), m.path("d").asDouble(Double.NaN)));
            case "fin" -> loop.run(rooms -> rooms.finish(link.player, number(m, "race"), number(m, "ms")));
            case "ride-on" -> loop.run(rooms -> rooms.rides().on(link.player, number(m, "map"), number(m, "wheels")));
            case "ride-want" -> loop.run(rooms -> rooms.rides().want(link.player, number(m, "map"), number(m, "from"), number(m, "to"), number(m, "wheels")));
            case "ride-take" -> loop.run(rooms -> rooms.rides().answer(link.player, number(m, "id"), m.path("yes").asBoolean()));
            case "ride-step" -> loop.run(rooms -> rooms.rides().step(link.player, number(m, "n")));
            case "ride-say" -> loop.run(rooms -> rooms.rides().say(link.player, number(m, "n")));
            case "ride-rate" -> loop.run(rooms -> rooms.rides().rate(link.player, number(m, "stars")));
            case "ride-off" -> loop.run(rooms -> rooms.rides().off(link.player));
            case "ping" -> loop.run(rooms -> rooms.ping(link.player, m.path("c").asDouble()));
            default -> {
                // from a newer client, or noise
            }
        }
    }

    private Link heard(WebSocketSession session) {
        Link link = links.get(session.getId());
        if (link == null || link.accept()) return link;
        link.outbox.close("flood");
        return null;
    }

    private void closeSilent() {
        long now = System.nanoTime();
        for (Link link : links.values()) {
            if (now - link.heardAt > SILENCE_NANOS) link.outbox.close("silent");
        }
    }

    private static String text(JsonNode m, String field) {
        return m.path(field).textValue();
    }

    /** Anything that is not a whole number becomes one that no rule accepts. */
    private static int number(JsonNode m, String field) {
        return m.path(field).canConvertToInt() && m.path(field).isIntegralNumber() ? m.path(field).intValue() : Integer.MIN_VALUE;
    }

    private static int[] look(JsonNode m) {
        JsonNode list = m.path("look");
        if (!list.isArray() || list.size() > 16) return null;
        int[] look = new int[list.size()];
        for (int i = 0; i < look.length; i++) look[i] = list.get(i).isInt() ? list.get(i).intValue() : -1;
        return look;
    }
}

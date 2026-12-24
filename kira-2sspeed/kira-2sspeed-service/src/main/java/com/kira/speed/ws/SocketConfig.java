package com.kira.speed.ws;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.websocket.server.ServerEndpointConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.TomcatRequestUpgradeStrategy;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

import java.util.Collections;
import java.util.Enumeration;
import java.util.Map;

@Configuration
@EnableWebSocket
class SocketConfig implements WebSocketConfigurer {
    private final RaceSocket socket;
    private final String[] allowedOrigins;

    SocketConfig(RaceSocket socket, @Value("${app.allowed-origins}") String[] allowedOrigins) {
        this.socket = socket;
        this.allowedOrigins = allowedOrigins;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(socket, "/ws")
                .setHandshakeHandler(new DefaultHandshakeHandler(new Uncompressed()))
                .setAllowedOriginPatterns(allowedOrigins);
    }

    /**
     * Deflating 300-byte frames of floats 20 times a second costs time on both ends and saves next to nothing. Tomcat
     * agrees to permessage-deflate on its own whenever a browser offers it, so the offer is hidden from it.
     */
    private static final class Uncompressed extends TomcatRequestUpgradeStrategy {
        @Override
        protected void upgradeHttpToWebSocket(HttpServletRequest request, HttpServletResponse response,
                ServerEndpointConfig config, Map<String, String> pathParams) throws Exception {
            super.upgradeHttpToWebSocket(new HttpServletRequestWrapper(request) {
                @Override
                public Enumeration<String> getHeaders(String name) {
                    return WebSocketHttpHeaders.SEC_WEBSOCKET_EXTENSIONS.equalsIgnoreCase(name)
                            ? Collections.emptyEnumeration() : super.getHeaders(name);
                }
            }, response, config, pathParams);
        }
    }
}

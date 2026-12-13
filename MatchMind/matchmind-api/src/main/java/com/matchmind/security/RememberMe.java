package com.matchmind.security;

import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.http.ResponseCookie;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * "Remember me" sign-ins (V53): a random token in an HttpOnly, Secure, SameSite=Strict cookie scoped to
 * {@code /api/v1/auth}, read only by {@code POST /auth/resume}. The database keeps its SHA-256, never the token. A token
 * works until Sign out, or until {@code users.token_version} moves (logout-all, password change or reset, disabled user).
 */
@Component
@RequiredArgsConstructor
public class RememberMe {
    public static final String COOKIE = "mm_remember";
    static final String PATH = "/api/v1/auth";
    /** Chrome caps cookies at 400 days; every resume sets it again, so it lasts while it is used. */
    static final Duration MAX_AGE = Duration.ofDays(400);
    private static final SecureRandom RANDOM = new SecureRandom();
    private final JdbcTemplate jdbc;
    private final UserRepository users;

    /** A new token for the user; the caller sends it as {@link #cookie(String)}. */
    public String create(User user) {
        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        jdbc.update("INSERT INTO remember_tokens (token_hash, user_id, token_version) VALUES (?, ?, ?)",
            hash(token), user.getId(), user.getTokenVersion());
        return token;
    }

    /** The active user this token still signs in, or empty (a stale token is deleted). */
    public Optional<User> use(String token) {
        if (token == null || token.isBlank() || token.length() > 100) return Optional.empty();
        byte[] h = hash(token);
        List<Row> rows = jdbc.query("SELECT user_id, token_version FROM remember_tokens WHERE token_hash = ?",
            (rs, i) -> new Row(rs.getObject("user_id", UUID.class), rs.getInt("token_version")), (Object) h);
        if (rows.isEmpty()) return Optional.empty();
        Optional<User> user = users.findById(rows.getFirst().userId())
            .filter(User::active).filter(u -> u.getTokenVersion() == rows.getFirst().tokenVersion());
        if (user.isEmpty()) jdbc.update("DELETE FROM remember_tokens WHERE token_hash = ?", (Object) h);
        else jdbc.update("UPDATE remember_tokens SET last_used_at = now() WHERE token_hash = ?", (Object) h);
        return user;
    }

    public void forget(String token) {
        if (token != null && !token.isBlank()) jdbc.update("DELETE FROM remember_tokens WHERE token_hash = ?", (Object) hash(token));
    }

    /** Every session of the user ended (logout-all, password change or reset, status change): drop its tokens too. */
    @EventListener
    void onSessionsRevoked(SessionsRevoked revoked) {
        if (revoked.tokenId() == null) jdbc.update("DELETE FROM remember_tokens WHERE user_id = ?", revoked.userId());
    }

    public String cookie(String token) {
        return ResponseCookie.from(COOKIE, token).path(PATH).httpOnly(true).secure(true).sameSite("Strict")
            .maxAge(MAX_AGE).build().toString();
    }

    public String clearCookie() {
        return ResponseCookie.from(COOKIE, "").path(PATH).httpOnly(true).secure(true).sameSite("Strict")
            .maxAge(0).build().toString();
    }

    private static byte[] hash(String token) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private record Row(UUID userId, int tokenVersion) {
    }
}

-- "Remember me": a sign-in that lasts until the user signs out (POST /api/v1/auth/resume).
-- The browser keeps a random token in an HttpOnly cookie; only its SHA-256 is stored here. A row is valid while the
-- user is ACTIVE and users.token_version still equals token_version, so logout-all, a password change or reset and a
-- disabled account end it like every other session.
CREATE TABLE remember_tokens (
    token_hash    BYTEA       PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id       UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_version INTEGER     NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_remember_tokens_user ON remember_tokens (user_id);

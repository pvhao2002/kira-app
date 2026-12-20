-- Smart Life foundation (spec §7.1, §7.2). Never edit after it is applied: add V<n> files instead.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE admin_user (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email_norm    text        NOT NULL UNIQUE CHECK (email_norm = lower(btrim(email_norm))),
  password_hash text        NOT NULL,
  role          text        NOT NULL CHECK (role IN ('EDITOR', 'REVIEWER', 'ADMIN')),
  enabled       boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  version       bigint      NOT NULL DEFAULT 1
);

-- Spring Session JDBC (schema-postgresql.sql of spring-session-jdbc). PRINCIPAL_NAME holds admin_user.id.
CREATE TABLE spring_session (
  primary_id            char(36)     NOT NULL,
  session_id            char(36)     NOT NULL,
  creation_time         bigint       NOT NULL,
  last_access_time      bigint       NOT NULL,
  max_inactive_interval int          NOT NULL,
  expiry_time           bigint       NOT NULL,
  principal_name        varchar(100),
  CONSTRAINT spring_session_pk PRIMARY KEY (primary_id)
);
CREATE UNIQUE INDEX spring_session_ix1 ON spring_session (session_id);
CREATE INDEX spring_session_ix2 ON spring_session (expiry_time);
CREATE INDEX spring_session_ix3 ON spring_session (principal_name);

CREATE TABLE spring_session_attributes (
  session_primary_id char(36)     NOT NULL,
  attribute_name     varchar(200) NOT NULL,
  attribute_bytes    bytea        NOT NULL,
  CONSTRAINT spring_session_attributes_pk PRIMARY KEY (session_primary_id, attribute_name),
  CONSTRAINT spring_session_attributes_fk FOREIGN KEY (session_primary_id)
    REFERENCES spring_session (primary_id) ON DELETE CASCADE
);

-- Who changed what. Never holds secrets; details keep e.g. old and new link URL for an audited replace.
CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    bigint      REFERENCES admin_user (id),
  action      text        NOT NULL,
  entity_type text        NOT NULL,
  entity_id   bigint,
  before_hash text,
  after_hash  text,
  details     jsonb,
  trace_id    text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_entity_ix ON audit_log (entity_type, entity_id, created_at);
CREATE INDEX audit_log_created_ix ON audit_log (created_at);

-- Outbox: written in the same transaction as the business change; payload carries ids and versions only.
CREATE TABLE outbox_event (
  event_id          uuid        PRIMARY KEY,
  type              text        NOT NULL,
  aggregate_id      bigint      NOT NULL,
  aggregate_version bigint      NOT NULL,
  payload           jsonb       NOT NULL,
  created_at        timestamptz NOT NULL
);

-- One row per (event, consumer); each consumer retries on its own.
CREATE TABLE event_delivery (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id    uuid        NOT NULL REFERENCES outbox_event (event_id),
  consumer    text        NOT NULL,
  state       text        NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING', 'DONE', 'DEAD')),
  attempts    int         NOT NULL DEFAULT 0,
  next_run_at timestamptz NOT NULL,
  lease_token uuid,
  lease_until timestamptz,
  last_error  text,
  updated_at  timestamptz NOT NULL,
  CONSTRAINT event_delivery_uq UNIQUE (event_id, consumer)
);
CREATE INDEX event_delivery_pending_ix ON event_delivery (next_run_at) WHERE state = 'PENDING';
CREATE INDEX event_delivery_state_ix ON event_delivery (state, id);

-- Idempotency-Key results, kept 24 hours (spec §9.1).
CREATE TABLE idempotency_record (
  actor_id    bigint      NOT NULL,
  idem_key    text        NOT NULL CHECK (length(idem_key) BETWEEN 1 AND 100),
  route       text        NOT NULL,
  fingerprint text        NOT NULL,
  response    jsonb,
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  PRIMARY KEY (actor_id, idem_key)
);
CREATE INDEX idempotency_record_expires_ix ON idempotency_record (expires_at);

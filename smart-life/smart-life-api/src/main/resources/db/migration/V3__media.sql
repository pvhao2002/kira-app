-- Media (spec §7.2, §11). Object keys are provider-neutral; the public host is configured, never stored.
CREATE TABLE media_asset (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider         text        NOT NULL CHECK (provider IN ('LOCAL', 'R2')),
  object_key       text        NOT NULL,  -- tmp/... while PENDING, then originals/...
  status           text        NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'READY', 'DELETED', 'REVOKED')),
  mime_type        text        NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes       bigint      CHECK (size_bytes BETWEEN 1 AND 15728640),
  sha256           text        CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  width            int         CHECK (width > 0),
  height           int         CHECK (height > 0),
  widths           int[]       NOT NULL DEFAULT '{}',  -- public webp renditions that exist
  rights           text,
  rights_expire_at timestamptz,
  alt              text,
  created_by       bigint      NOT NULL REFERENCES admin_user (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  version          bigint      NOT NULL DEFAULT 1,
  CONSTRAINT media_asset_key_uq UNIQUE (provider, object_key),
  -- READY means processed, measured and cleared for use.
  CONSTRAINT media_asset_ready_complete CHECK (status <> 'READY' OR (sha256 IS NOT NULL AND width IS NOT NULL
    AND height IS NOT NULL AND rights IS NOT NULL AND length(btrim(rights)) > 0))
);
CREATE INDEX media_asset_status_ix ON media_asset (status, created_at DESC);

-- Where an asset is shown. target_* is polymorphic (article, product, author...), checked in services and by the
-- orphan job, so there is no foreign key on it (spec §7.2).
CREATE TABLE media_usage (
  media_id    bigint      NOT NULL REFERENCES media_asset (id),
  target_type text        NOT NULL,
  target_id   bigint      NOT NULL,
  alt         text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (media_id, target_type, target_id)
);
CREATE INDEX media_usage_target_ix ON media_usage (target_type, target_id);

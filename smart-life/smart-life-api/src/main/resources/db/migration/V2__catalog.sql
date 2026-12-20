-- Catalog and affiliate (spec §5.1, §7.2). Money is bigint VND >= 0; unknown price is NULL.
-- Not here on purpose: price_snapshot (P2) and pending_change (P1).

CREATE TABLE category (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id  bigint REFERENCES category (id),
  slug       text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name       text        NOT NULL,
  intro      text,
  sort_order int         NOT NULL DEFAULT 0,
  enabled    boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    bigint      NOT NULL DEFAULT 1,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX category_parent_ix ON category (parent_id);

CREATE TABLE product (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text        NOT NULL,
  brand       text,
  model_code  text,
  description text,
  limitations text,
  attributes  jsonb       NOT NULL DEFAULT '{}'::jsonb,
  visibility  text        NOT NULL DEFAULT 'HIDDEN' CHECK (visibility IN ('PUBLIC', 'HIDDEN')),
  verified_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  version     bigint      NOT NULL DEFAULT 1
);
-- Same model code under different brands is allowed, so this index is not unique.
CREATE INDEX product_brand_model_ix ON product (lower(brand), lower(model_code));

CREATE TABLE variant (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id            bigint      NOT NULL REFERENCES product (id),
  code                  text        NOT NULL,
  label                 text,
  spec_json             jsonb       NOT NULL DEFAULT '{}'::jsonb,
  is_default            boolean     NOT NULL DEFAULT false,
  enabled               boolean     NOT NULL DEFAULT true,
  price_band_min_vnd    bigint,
  price_band_max_vnd    bigint,
  price_band_verified_at timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  version               bigint      NOT NULL DEFAULT 1,
  CONSTRAINT variant_code_uq UNIQUE (product_id, code),
  CONSTRAINT variant_id_product_uq UNIQUE (id, product_id),
  CONSTRAINT variant_band_all_or_none CHECK (
    (price_band_min_vnd IS NULL AND price_band_max_vnd IS NULL AND price_band_verified_at IS NULL)
    OR (price_band_min_vnd IS NOT NULL AND price_band_max_vnd IS NOT NULL AND price_band_verified_at IS NOT NULL)),
  CONSTRAINT variant_band_order CHECK (
    price_band_min_vnd IS NULL OR (0 <= price_band_min_vnd AND price_band_min_vnd <= price_band_max_vnd))
);
CREATE UNIQUE INDEX variant_one_default_uq ON variant (product_id) WHERE is_default;

CREATE TABLE product_category (
  product_id  bigint  NOT NULL REFERENCES product (id),
  category_id bigint  NOT NULL REFERENCES category (id),
  is_primary  boolean NOT NULL DEFAULT false,
  PRIMARY KEY (product_id, category_id)
);
CREATE UNIQUE INDEX product_category_one_primary_uq ON product_category (product_id) WHERE is_primary;
CREATE INDEX product_category_category_ix ON product_category (category_id);

CREATE TABLE shop (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  platform     text        NOT NULL,
  external_id  text        NOT NULL,
  display_name text        NOT NULL,
  status       text        NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('APPROVED', 'BLOCKED')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  version      bigint      NOT NULL DEFAULT 1,
  CONSTRAINT shop_platform_external_uq UNIQUE (platform, external_id)
);

CREATE TABLE offer (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id     bigint      NOT NULL,
  product_id     bigint      NOT NULL,
  shop_id        bigint      NOT NULL REFERENCES shop (id),
  source         text        NOT NULL,
  external_ref   text        NOT NULL,
  shop_offer_ref text,
  price_vnd      bigint      CHECK (price_vnd >= 0),
  stock          text        NOT NULL DEFAULT 'UNKNOWN' CHECK (stock IN ('IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN')),
  price_basis    text        NOT NULL DEFAULT 'STANDARD' CHECK (price_basis IN ('STANDARD', 'VOUCHER', 'MEMBER', 'BUNDLE')),
  checked_at     timestamptz,
  valid_until    timestamptz,
  status         text        NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'REVOKED')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  version        bigint      NOT NULL DEFAULT 1,
  -- The offer really belongs to the variant it names, and that variant to the product.
  CONSTRAINT offer_variant_fk FOREIGN KEY (variant_id, product_id) REFERENCES variant (id, product_id),
  CONSTRAINT offer_source_ref_uq UNIQUE (source, external_ref)
);
CREATE INDEX offer_variant_status_price_ix ON offer (variant_id, status, price_vnd);
CREATE INDEX offer_product_ix ON offer (product_id);

CREATE TABLE campaign (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code         text        NOT NULL UNIQUE,
  provider     text        NOT NULL,
  external_ref text,
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz,
  enabled      boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  version      bigint      NOT NULL DEFAULT 1,
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
INSERT INTO campaign (code, provider, starts_at) VALUES ('DEFAULT', 'shopee', '2026-01-01T00:00:00Z');

CREATE TABLE affiliate_link (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id    bigint      NOT NULL REFERENCES offer (id),
  campaign_id bigint      NOT NULL REFERENCES campaign (id),
  url         text        NOT NULL CHECK (url LIKE 'https://%'),
  seq         int         NOT NULL,
  sub_ids     jsonb,
  state       text        NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE', 'INACTIVE', 'REVOKED')),
  approved_by bigint REFERENCES admin_user (id),
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  version     bigint      NOT NULL DEFAULT 1,
  CONSTRAINT affiliate_link_seq_uq UNIQUE (offer_id, campaign_id, seq),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  -- No two ACTIVE links of one offer and campaign may overlap in time; [a, b) ranges may touch.
  CONSTRAINT affiliate_link_no_overlap EXCLUDE USING gist (
    offer_id WITH =, campaign_id WITH =,
    tstzrange(starts_at, coalesce(ends_at, 'infinity')) WITH &&) WHERE (state = 'ACTIVE')
);

CREATE TABLE import_batch (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source       text        NOT NULL,
  file_hash    text        NOT NULL,
  status       text        NOT NULL CHECK (status IN ('PREVIEWED', 'COMMITTED', 'REJECTED')),
  rows_json    jsonb       NOT NULL,
  diff_json    jsonb       NOT NULL,
  errors_json  jsonb       NOT NULL,
  created_by   bigint      NOT NULL REFERENCES admin_user (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  committed_by bigint REFERENCES admin_user (id),
  committed_at timestamptz
);
CREATE INDEX import_batch_hash_ix ON import_batch (source, file_hash);

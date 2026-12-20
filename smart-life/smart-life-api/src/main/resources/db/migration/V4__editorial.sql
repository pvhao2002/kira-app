-- Editorial (spec §4.2, §7.2). Article holds the public lifecycle; revisions hold content and review workflow.

CREATE TABLE author_profile (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_user_id   bigint UNIQUE REFERENCES admin_user (id),
  slug            text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  display_name    text        NOT NULL CHECK (length(btrim(display_name)) > 0),
  bio             text,
  avatar_media_id bigint REFERENCES media_asset (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  version         bigint      NOT NULL DEFAULT 1
);

CREATE TABLE article (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug                  text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  type                  text        NOT NULL CHECK (type IN ('GUIDE', 'LIST')),
  author_id             bigint      NOT NULL REFERENCES author_profile (id),
  -- DRAFT = never published. Only PUBLISHED is visible to the public API.
  state                 text        NOT NULL DEFAULT 'DRAFT'
                        CHECK (state IN ('DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED')),
  published_revision_id bigint,
  first_published_at    timestamptz,
  published_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  version               bigint      NOT NULL DEFAULT 1,  -- the article's ETag: bumps on every save and workflow step
  CHECK (state = 'DRAFT' OR published_revision_id IS NOT NULL)
);
CREATE INDEX article_state_published_ix ON article (state, published_at DESC);

CREATE TABLE article_revision (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  article_id       bigint      NOT NULL REFERENCES article (id),
  seq              int         NOT NULL,
  workflow_state   text        NOT NULL DEFAULT 'DRAFT'
                   CHECK (workflow_state IN ('DRAFT', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED')),
  title            text        NOT NULL,
  summary          text,
  blocks_json      jsonb       NOT NULL DEFAULT '[]'::jsonb,
  seo_json         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  content_hash     text,
  created_by       bigint      NOT NULL REFERENCES admin_user (id),
  reviewer_id      bigint REFERENCES admin_user (id),
  reviewed_at      timestamptz,
  review_checklist jsonb,
  scheduled_at     timestamptz,
  scheduled_by     bigint REFERENCES admin_user (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT article_revision_seq_uq UNIQUE (article_id, seq),
  CONSTRAINT article_revision_id_article_uq UNIQUE (id, article_id),
  CHECK ((workflow_state = 'SCHEDULED') = (scheduled_at IS NOT NULL))
);
CREATE INDEX article_revision_due_ix ON article_revision (workflow_state, scheduled_at);

ALTER TABLE article ADD CONSTRAINT article_published_revision_fk
  FOREIGN KEY (published_revision_id, id) REFERENCES article_revision (id, article_id);

-- Reviewed content never changes: only DRAFT revisions are edited (spec §4.2.1).
CREATE FUNCTION article_revision_content_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.workflow_state <> 'DRAFT' AND (NEW.title, NEW.summary, NEW.blocks_json, NEW.seo_json)
       IS DISTINCT FROM (OLD.title, OLD.summary, OLD.blocks_json, OLD.seo_json) THEN
    RAISE EXCEPTION 'revision % is % and its content is frozen', OLD.id, OLD.workflow_state
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER article_revision_content_frozen BEFORE UPDATE ON article_revision
  FOR EACH ROW EXECUTE FUNCTION article_revision_content_frozen();

CREATE TABLE content_category (
  article_id  bigint  NOT NULL REFERENCES article (id),
  category_id bigint  NOT NULL REFERENCES category (id),
  is_primary  boolean NOT NULL DEFAULT false,
  PRIMARY KEY (article_id, category_id)
);
CREATE UNIQUE INDEX content_category_one_primary_uq ON content_category (article_id) WHERE is_primary;
CREATE INDEX content_category_category_ix ON content_category (category_id);

-- A CTA position in a published revision: placement_key = article:{revision_id}:{block_id}:{position} (spec §5.1).
CREATE TABLE placement (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  revision_id bigint NOT NULL,
  article_id  bigint NOT NULL,
  block_id    text   NOT NULL,
  position    int    NOT NULL CHECK (position >= 0),
  product_id  bigint NOT NULL REFERENCES product (id),
  variant_id  bigint,
  campaign_id bigint NOT NULL REFERENCES campaign (id),
  CONSTRAINT placement_uq UNIQUE (revision_id, block_id, position),
  CONSTRAINT placement_revision_fk FOREIGN KEY (revision_id, article_id) REFERENCES article_revision (id, article_id),
  CONSTRAINT placement_variant_fk FOREIGN KEY (variant_id, product_id) REFERENCES variant (id, product_id)
);
CREATE INDEX placement_product_ix ON placement (product_id, variant_id);

CREATE TABLE collection (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug       text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title      text        NOT NULL,
  intro      text,
  state      text        NOT NULL DEFAULT 'HIDDEN' CHECK (state IN ('PUBLIC', 'HIDDEN')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    bigint      NOT NULL DEFAULT 1
);

CREATE TABLE collection_item (
  collection_id bigint NOT NULL REFERENCES collection (id),
  product_id    bigint NOT NULL REFERENCES product (id),
  variant_id    bigint,
  reason        text   NOT NULL CHECK (length(btrim(reason)) > 0),
  rank          int    NOT NULL CHECK (rank > 0),
  PRIMARY KEY (collection_id, rank),
  CONSTRAINT collection_item_variant_fk FOREIGN KEY (variant_id, product_id) REFERENCES variant (id, product_id)
);
CREATE INDEX collection_item_product_ix ON collection_item (product_id);

-- Internal paths only; the service refuses loops and collapses chains.
CREATE TABLE slug_redirect (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  old_path   text        NOT NULL UNIQUE CHECK (old_path ~ '^/[a-z0-9/-]+$'),
  new_path   text        NOT NULL CHECK (new_path ~ '^/[a-z0-9/-]+$'),
  created_by bigint REFERENCES admin_user (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (old_path <> new_path)
);

-- Keyword search index (spec §7.3, §8.2). One row per PRODUCT/ARTICLE/COLLECTION, written by the API from approved,
-- public content: *_norm keep accents, *_fold drop them (computed by VnNormalizer, never by unaccent), so one tsquery
-- serves both ways of typing (§8.3 B). No prices, URLs or commissions are stored here.
-- Embeddings (search_embedding) come with the semantic branch, Task 4.6.
CREATE TABLE search_document (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type    text   NOT NULL CHECK (entity_type IN ('PRODUCT', 'ARTICLE', 'COLLECTION')),
  entity_id      bigint NOT NULL,
  title_norm     text   NOT NULL,
  title_fold     text   NOT NULL,
  body_norm      text   NOT NULL DEFAULT '',
  body_fold      text   NOT NULL DEFAULT '',
  model_norm     text   NOT NULL DEFAULT '',
  terms          tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple'::regconfig, title_norm), 'A') ||
    setweight(to_tsvector('simple'::regconfig, model_norm), 'A') ||
    setweight(to_tsvector('simple'::regconfig, body_norm), 'B') ||
    setweight(to_tsvector('simple'::regconfig, title_fold), 'C') ||
    setweight(to_tsvector('simple'::regconfig, body_fold), 'D')
  ) STORED,
  semantic_text  text   NOT NULL,
  content_hash   text   NOT NULL,
  source_version bigint NOT NULL,
  is_public      boolean NOT NULL DEFAULT false,
  UNIQUE (entity_type, entity_id)
);
CREATE INDEX sl_doc_terms ON search_document USING gin (terms) WHERE is_public;
CREATE INDEX sl_doc_trgm ON search_document USING gin (title_fold gin_trgm_ops) WHERE is_public;
-- Typo fallback for a query typed with accents: on the folded title it would match bàn for bạn (§8.1).
CREATE INDEX sl_doc_trgm_norm ON search_document USING gin (title_norm gin_trgm_ops) WHERE is_public;
CREATE INDEX sl_doc_code ON search_document (model_norm) WHERE is_public;

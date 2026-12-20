-- Search synonyms (spec §7: synonym_rule). Moved ahead of the search index (now V6) so the Back Office can curate
-- them before search ships. An editor drafts; a reviewer activates. Expansion is one step at query time, and an
-- ACTIVE set never contains a cycle (checked by the API on activation).
CREATE TABLE synonym_rule (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  term_norm   text        NOT NULL CHECK (length(term_norm) BETWEEN 1 AND 100),
  expansions  text[]      NOT NULL CHECK (cardinality(expansions) BETWEEN 1 AND 20),
  scope       text        NOT NULL DEFAULT 'GLOBAL' CHECK (scope = 'GLOBAL'),
  state       text        NOT NULL DEFAULT 'DRAFT' CHECK (state IN ('DRAFT', 'ACTIVE')),
  created_by  bigint      NOT NULL REFERENCES admin_user (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  version     bigint      NOT NULL DEFAULT 1
);

-- One active rule per term: two would make the expansion depend on row order.
CREATE UNIQUE INDEX synonym_rule_active_term_uq ON synonym_rule (scope, term_norm) WHERE state = 'ACTIVE';
CREATE INDEX synonym_rule_updated_idx ON synonym_rule (updated_at DESC, id DESC);

-- Keep existing cards and payments intact. Unassigned cards are private until
-- the configured legacy owner signs in with a verified Cloudflare Access token.
ALTER TABLE cards ADD COLUMN owner_id TEXT;
CREATE INDEX cards_owner_id_idx ON cards (owner_id);

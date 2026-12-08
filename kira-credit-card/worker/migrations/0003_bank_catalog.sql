CREATE TABLE banks (
  code       TEXT PRIMARY KEY NOT NULL,
  bin        TEXT NOT NULL,
  short_name TEXT NOT NULL CHECK (length(short_name) BETWEEN 1 AND 60),
  name       TEXT NOT NULL,
  logo_path  TEXT,
  active     INTEGER NOT NULL CHECK (active IN (0, 1))
);

ALTER TABLE cards ADD COLUMN bank_code TEXT REFERENCES banks(code);
ALTER TABLE cards ADD COLUMN card_name TEXT CHECK (length(card_name) BETWEEN 1 AND 80);
-- Existing cards are eligible for backfill. Writes to the API confirm the user's choice.
ALTER TABLE cards ADD COLUMN bank_backfill_pending INTEGER NOT NULL DEFAULT 1
  CHECK (bank_backfill_pending IN (0, 1));

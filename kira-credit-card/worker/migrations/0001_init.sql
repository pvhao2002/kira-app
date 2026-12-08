-- kira-credit-card: cards and the months their statement was paid. Cycles themselves are computed (src/cycles.ts).
CREATE TABLE cards (
  id            INTEGER PRIMARY KEY,
  bank          TEXT    NOT NULL CHECK (length(bank) BETWEEN 1 AND 60),
  last4         TEXT    NOT NULL CHECK (last4 GLOB '[0-9][0-9][0-9][0-9]'),
  statement_day INTEGER NOT NULL CHECK (statement_day BETWEEN 1 AND 31),
  due_day       INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  created_at    TEXT    NOT NULL
);

CREATE TABLE payments (
  card_id     INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  cycle_month TEXT    NOT NULL CHECK (cycle_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  paid_at     TEXT    NOT NULL,
  PRIMARY KEY (card_id, cycle_month)
);

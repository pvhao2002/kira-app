-- kira-travel: trips, their plan items, the shared board (links/notes/photos), and board photos.
CREATE TABLE trips (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  start_date  TEXT,
  end_date    TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE plan_items (
  id          INTEGER PRIMARY KEY,
  trip_id     TEXT    NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  kind        TEXT    NOT NULL CHECK (kind IN ('transport','stay','food','play','ticket','other')),
  day         TEXT,
  time        TEXT,
  title       TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  note        TEXT,
  link        TEXT,
  cost        INTEGER CHECK (cost >= 0), -- whole VND
  done        INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  created_at  TEXT    NOT NULL
);
CREATE INDEX plan_items_trip ON plan_items(trip_id);

CREATE TABLE images (
  id          TEXT PRIMARY KEY,
  trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  mime        TEXT NOT NULL,
  data        BLOB NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX images_trip ON images(trip_id);

CREATE TABLE messages (
  id          INTEGER PRIMARY KEY,
  trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  author      TEXT NOT NULL CHECK (length(author) BETWEEN 1 AND 40),
  text        TEXT,
  link        TEXT,
  image_id    TEXT REFERENCES images(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX messages_trip ON messages(trip_id);

-- What the prediction job predicts (docs/agents/aiscore-predict.md). The admin watches whole leagues of the AiScore
-- feed (every match of the league, today and later) and/or single matches; a match row overrides its league:
-- watched = true adds a match of an unwatched league, false leaves out one match of a watched league.

CREATE TABLE watch_leagues (
    league     VARCHAR(160) PRIMARY KEY,
    created_by UUID         REFERENCES users (id),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE watch_matches (
    match_id   UUID        PRIMARY KEY REFERENCES matches (id),
    watched    BOOLEAN     NOT NULL,
    created_by UUID        REFERENCES users (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

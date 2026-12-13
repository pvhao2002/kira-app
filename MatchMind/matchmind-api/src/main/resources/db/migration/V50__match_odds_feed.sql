-- AiScore odds feed. An agent (Claude desktop driving Chrome, docs/agents/aiscore-odds-feed.md) reads the matches
-- that have odds on AiScore and posts them every 10 minutes, in batches, to POST /api/v1/matches/feed. Each match
-- is upserted like a prediction's match (fixture link included), its odds go to match_odds and, while it is LIVE, its
-- latest stats to match_live_stats.
-- match_odds is append-only: a snapshot is added only when the market's line or a price differs from the latest
-- snapshot of that match and market, so the rows are the odds movement.
-- Keep dollar-brace pairs out of this file: Flyway would read them as placeholders.

CREATE TABLE match_odds (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_id    UUID         NOT NULL REFERENCES matches (id),
    market      VARCHAR(16)  NOT NULL CHECK (market IN ('1X2', 'AH', 'OU', 'CORNER_AH', 'CORNER_OU')),
    -- PRE_MATCH or LIVE: the match's status when the snapshot was received.
    odds_stage  VARCHAR(16)  NOT NULL CHECK (odds_stage IN ('PRE_MATCH', 'LIVE')),
    line        NUMERIC(6, 2),
    home_odds   NUMERIC(8, 3) CHECK (home_odds > 1),
    draw_odds   NUMERIC(8, 3) CHECK (draw_odds > 1),
    away_odds   NUMERIC(8, 3) CHECK (away_odds > 1),
    over_odds   NUMERIC(8, 3) CHECK (over_odds > 1),
    under_odds  NUMERIC(8, 3) CHECK (under_odds > 1),
    received_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- Same market rules as prediction_odds: AH lines are quoted for the home side, quarter steps, totals >= 0.
    CONSTRAINT ck_match_odds_line CHECK (CASE WHEN market = '1X2' THEN line IS NULL
        ELSE line IS NOT NULL AND line * 4 = trunc(line * 4) END),
    CONSTRAINT ck_match_odds_ou_line CHECK (market NOT IN ('OU', 'CORNER_OU') OR line >= 0),
    -- Exactly the prices the market needs.
    CONSTRAINT ck_match_odds_prices CHECK (CASE
        WHEN market = '1X2' THEN home_odds IS NOT NULL AND draw_odds IS NOT NULL AND away_odds IS NOT NULL
            AND over_odds IS NULL AND under_odds IS NULL
        WHEN market IN ('AH', 'CORNER_AH') THEN home_odds IS NOT NULL AND away_odds IS NOT NULL
            AND draw_odds IS NULL AND over_odds IS NULL AND under_odds IS NULL
        ELSE over_odds IS NOT NULL AND under_odds IS NOT NULL
            AND home_odds IS NULL AND draw_odds IS NULL AND away_odds IS NULL END)
);
CREATE INDEX ix_match_odds_match ON match_odds (match_id, market, received_at DESC);

CREATE TRIGGER trg_match_odds_immutable BEFORE UPDATE OR DELETE ON match_odds
    FOR EACH ROW EXECUTE FUNCTION mm_forbid_change();
CREATE TRIGGER trg_match_odds_no_truncate BEFORE TRUNCATE ON match_odds
    FOR EACH STATEMENT EXECUTE FUNCTION mm_forbid_change();

-- Only the latest live state of a match: each feed call overwrites it. Final results stay in matches (results API).
CREATE TABLE match_live_stats (
    match_id                UUID PRIMARY KEY REFERENCES matches (id),
    match_minute            SMALLINT CHECK (match_minute BETWEEN 0 AND 150),
    home_score              SMALLINT CHECK (home_score >= 0),
    away_score              SMALLINT CHECK (away_score >= 0),
    possession_home         NUMERIC(5, 2) CHECK (possession_home BETWEEN 0 AND 100),
    possession_away         NUMERIC(5, 2) CHECK (possession_away BETWEEN 0 AND 100),
    shots_home              SMALLINT CHECK (shots_home >= 0),
    shots_away              SMALLINT CHECK (shots_away >= 0),
    shots_on_target_home    SMALLINT CHECK (shots_on_target_home >= 0),
    shots_on_target_away    SMALLINT CHECK (shots_on_target_away >= 0),
    corners_home            SMALLINT CHECK (corners_home >= 0),
    corners_away            SMALLINT CHECK (corners_away >= 0),
    yellow_cards_home       SMALLINT CHECK (yellow_cards_home >= 0),
    yellow_cards_away       SMALLINT CHECK (yellow_cards_away >= 0),
    red_cards_home          SMALLINT CHECK (red_cards_home >= 0),
    red_cards_away          SMALLINT CHECK (red_cards_away >= 0),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_match_live_stats_pairs CHECK ((home_score IS NULL) = (away_score IS NULL)
        AND (possession_home IS NULL) = (possession_away IS NULL) AND (shots_home IS NULL) = (shots_away IS NULL)
        AND (shots_on_target_home IS NULL) = (shots_on_target_away IS NULL)
        AND (corners_home IS NULL) = (corners_away IS NULL)
        AND (yellow_cards_home IS NULL) = (yellow_cards_away IS NULL)
        AND (red_cards_home IS NULL) = (red_cards_away IS NULL))
);

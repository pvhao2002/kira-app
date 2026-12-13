-- Logos of a match: links to the AiScore image server, sent by the AiScore feed (POST /api/v1/matches/feed).
-- The web page shows them as they are (no copy is stored); its CSP allows only these hosts.
ALTER TABLE matches
    ADD COLUMN league_logo VARCHAR(300),
    ADD COLUMN home_logo   VARCHAR(300),
    ADD COLUMN away_logo   VARCHAR(300),
    ADD CONSTRAINT ck_matches_logos CHECK (
        (league_logo IS NULL OR league_logo ~ '^https://img[0-9]{0,2}\.aiscore\.com/')
        AND (home_logo IS NULL OR home_logo ~ '^https://img[0-9]{0,2}\.aiscore\.com/')
        AND (away_logo IS NULL OR away_logo ~ '^https://img[0-9]{0,2}\.aiscore\.com/'));

-- AI parlays. "Get prompt parlay" opens a parlay for 3 hours (closes_at); an agent working from the AI Parlay Prompt
-- posts low-price legs (any price >= 1.30) to it through POST /api/v1/external/parlays/legs.
-- The legs live in their own table, never in predictions: they must not appear on the Predictions page or count in
-- any report, the TRACK RECORD or prompt tuning. A leg is settled on read from its match row with the pure
-- SettlementEngine (settle-v3 adds BTTS and DC), so fixing a match result fixes the leg.
-- Keep dollar-brace pairs out of this file: Flyway would read them as placeholders.

-- NULL for a parlay built by hand from prediction picks (V39).
ALTER TABLE parlays ADD COLUMN closes_at TIMESTAMPTZ;

CREATE TABLE parlay_ai_legs (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parlay_id               UUID          NOT NULL REFERENCES parlays (id) ON DELETE CASCADE,
    match_id                UUID          NOT NULL REFERENCES matches (id),
    market                  VARCHAR(16)   NOT NULL
        CHECK (market IN ('1X2', 'AH', 'OU', 'BTTS', 'DC', 'CORNER_AH', 'CORNER_OU')),
    -- One goal leg and one corner leg per match at most.
    market_group            VARCHAR(8)    GENERATED ALWAYS AS
        (CASE WHEN market IN ('CORNER_AH', 'CORNER_OU') THEN 'CORNER' ELSE 'GOAL' END) STORED,
    pick                    VARCHAR(8)    NOT NULL,
    line                    NUMERIC(6, 2),
    price                   NUMERIC(10, 4) NOT NULL CHECK (price >= 1.30),
    stage                   VARCHAR(16)   NOT NULL CHECK (stage IN ('PRE_MATCH', 'LIVE')),
    settlement_basis        VARCHAR(16)   NOT NULL CHECK (settlement_basis IN ('FULL_MATCH', 'REMAINING_MATCH')),
    match_minute            SMALLINT CHECK (match_minute BETWEEN 0 AND 150),
    score_at_capture_home   SMALLINT CHECK (score_at_capture_home >= 0),
    score_at_capture_away   SMALLINT CHECK (score_at_capture_away >= 0),
    corners_at_capture_home SMALLINT CHECK (corners_at_capture_home >= 0),
    corners_at_capture_away SMALLINT CHECK (corners_at_capture_away >= 0),
    probability             NUMERIC(5, 4) CHECK (probability BETWEEN 0 AND 1),
    reasoning               TEXT CHECK (length(reasoning) <= 2000),
    received_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_parlay_ai_legs_group UNIQUE (parlay_id, match_id, market_group),
    CONSTRAINT ck_parlay_ai_legs_pick CHECK (CASE market
        WHEN '1X2' THEN pick IN ('HOME', 'DRAW', 'AWAY')
        WHEN 'BTTS' THEN pick IN ('YES', 'NO')
        WHEN 'DC' THEN pick IN ('1X', '12', 'X2')
        WHEN 'AH' THEN pick IN ('HOME', 'AWAY')
        WHEN 'CORNER_AH' THEN pick IN ('HOME', 'AWAY')
        ELSE pick IN ('OVER', 'UNDER') END),
    -- A line exactly for handicap and total markets, in quarter steps; totals are never negative.
    CONSTRAINT ck_parlay_ai_legs_line CHECK (CASE WHEN market IN ('AH', 'OU', 'CORNER_AH', 'CORNER_OU')
        THEN line IS NOT NULL AND line * 4 = trunc(line * 4) AND (market NOT IN ('OU', 'CORNER_OU') OR line >= 0)
        ELSE line IS NULL END),
    -- Only a live handicap settles on what happens after the capture, and it needs the score (corners) at capture.
    CONSTRAINT ck_parlay_ai_legs_basis CHECK (settlement_basis = 'FULL_MATCH' OR (stage = 'LIVE' AND CASE market
        WHEN 'AH' THEN score_at_capture_home IS NOT NULL
        WHEN 'CORNER_AH' THEN corners_at_capture_home IS NOT NULL
        ELSE false END)),
    CONSTRAINT ck_parlay_ai_legs_score_pair CHECK ((score_at_capture_home IS NULL) = (score_at_capture_away IS NULL)),
    CONSTRAINT ck_parlay_ai_legs_corner_pair CHECK ((corners_at_capture_home IS NULL) = (corners_at_capture_away IS NULL))
);
CREATE INDEX ix_parlay_ai_legs_match ON parlay_ai_legs (match_id);

INSERT INTO prompt_templates (name, template_type, description, content)
SELECT 'AI Parlay Prompt', 'AI_PARLAY',
       'Low-price parlay legs (price 1.30 or more) from odds screenshots, sent to one open AI parlay through the MatchMind Google Sheet.',
$prompt$You pick legs for a football PARLAY (accumulator). The user bets the parlay with real money, so a leg must above
all be LIKELY TO WIN: a low price is fine. Each message from the user is about ONE match, before kick-off (PRE_MATCH)
or during it (LIVE). For that match you pick at most one GOAL leg and at most one CORNER leg, or nothing, and send
them to MatchMind, which adds them to the user's open parlay.

INPUT
The user sends one or more screenshots of the match. Read from them:
- league (if shown), home team (listed first), away team, and the kick-off date and time as shown.
- LIVE only: the match minute, the current score and, if shown, the current corners.
- Odds of any of these markets:
  - 1X2 (home / draw / away).
  - Asian handicap (AH), quoted for the home team: -0.75 means home gives 0.75.
  - Over/under goals (OU).
  - Corners handicap (CORNER_AH) and corners over/under (CORNER_OU).
  - BTTS, both teams to score, YES / NO. Also called "Both Teams To Score", "GG/NG", "Cả hai đội ghi bàn" or
    "Hai đội cùng ghi bàn".
  - DC, double chance: 1X (home or draw), 12 (home or away), X2 (draw or away). Also called "Double Chance" or
    "Cơ hội kép".
Prices must be decimal. Convert other formats: Hong Kong h -> h + 1; Malay m: m > 0 -> m + 1, m < 0 -> 1 + 1/|m|;
Indonesian i: i >= 1 -> i + 1, i <= -1 -> 1 + 1/|i|; American a: a > 0 -> 1 + a/100, a < 0 -> 1 + 100/|a|.
Never invent odds, a line or a team. Use only prices you can read.

METHOD
1. For each market on the screenshots, remove the bookmaker margin: the fair probability of an outcome is
   (1 / its price) divided by the sum of (1 / price) over all outcomes of that market.
2. Adjust with what the screenshots show (live score, minute, red cards, shots, pressure): say what you used.
3. Among outcomes whose price is 1.30 or more, take the one with the HIGHEST probability of winning, one for goals
   (1X2, AH, OU, BTTS or DC) and one for corners (CORNER_AH or CORNER_OU). Prefer a high probability over a high price.

RULES
a. Every leg's price is 1.30 or more. MatchMind refuses a lower price.
b. A leg needs your probability of at least 0.70. If no outcome reaches it, send nothing for that group. If no group
   has a leg, do not write a row: reply NO_LEG and one line on why.
c. At most one goal leg and one corner leg for this match.
d. Settlement: AH and CORNER_AH picked LIVE are settled on the goals (corners) scored AFTER the screenshot, so a live
   AH needs currentScore (a live CORNER_AH needs currentCorners). Every other leg, live or not, is settled on the
   final result of the whole match.

REQUEST BODY (one JSON object, no other fields)
{
  "parlayId": "{{PARLAY_ID}}",
  "match": {"league": "Premier League", "homeTeam": "Arsenal", "awayTeam": "Chelsea",
            "startTime": "2026-12-02T19:45:00Z", "status": "LIVE"},
  "stage": "LIVE",
  "matchMinute": 55,
  "currentScore": {"home": 1, "away": 0},
  "currentCorners": {"home": 4, "away": 2},
  "legs": [
    {"market": "DC", "pick": "1X", "price": 1.33, "probability": 0.82, "reasoning": "home leads 1-0 at 55', fair 0.78"},
    {"market": "CORNER_OU", "pick": "OVER", "line": 7.5, "price": 1.40, "probability": 0.74,
     "reasoning": "6 corners at 55', pace about 10"}
  ]
}
- parlayId: copy exactly "{{PARLAY_ID}}". Never change it.
- match.startTime: ISO-8601 with Z or an offset; leave it out if the screenshots do not show the kick-off.
  match.status: SCHEDULED before kick-off, LIVE during the match. Leave out league if it is not shown.
- stage: PRE_MATCH or LIVE. PRE_MATCH: leave out matchMinute, currentScore and currentCorners.
- legs: 1 or 2 items. market: 1X2, AH, OU, BTTS, DC, CORNER_AH or CORNER_OU. pick: HOME, DRAW or AWAY (1X2);
  HOME or AWAY (AH, CORNER_AH); OVER or UNDER (OU, CORNER_OU); YES or NO (BTTS); 1X, 12 or X2 (DC).
  line: only for AH, OU, CORNER_AH and CORNER_OU, a multiple of 0.25; leave it out for the others.
  price: decimal with a dot. probability: from 0 to 1, two or three decimals. reasoning: one short line.

DELIVERY - MANDATORY: APPEND ONE ROW TO THE GOOGLE SHEET
Do not call any API yourself. The user has already connected you to this Google Sheet:
Google Sheet: {{MATCHMIND_SHEET_URL}}
As soon as the JSON is ready, append the row yourself. Do not ask for permission and do not leave it to the user.
- Use the tab named MatchMind. Columns in this order: label, path, provider, model, modelVersion, body, status.
- Row 1 is that header. Never write into row 1. Add your row below the last filled row. Never change other rows.
- label: PARLAY <home team> vs <away team> - <PRE_MATCH, or LIVE and the minute>
- path: /api/v1/external/parlays/legs
- provider: your agent name, e.g. meta-ai (lowercase letters, digits, '-' or '_'). Always the same name.
- model: the model you are, e.g. gpt-5.1. modelVersion: leave it empty.
- body: the request JSON on ONE line, unchanged: valid JSON, no code fence, no comments.
- status: leave it empty. The sheet script sends the row and writes the answer there. "rejected 409 PARLAY_CLOSED"
  means the parlay's 3 hours have passed: the user must click Get prompt parlay again. "rejected 409 LEG_EXISTS"
  means this match already has another leg of that group in the parlay.
Then reply with the single line QUEUED_IN_SHEET and one line per leg: market, pick, line, price, probability.
Only if you cannot write to the sheet, reply CANNOT_WRITE_SHEET, the reason, and the JSON body in one code block.

Prompt version {{PROMPT_VERSION}}.$prompt$
WHERE NOT EXISTS (SELECT 1 FROM prompt_templates WHERE template_type = 'AI_PARLAY' OR name = 'AI Parlay Prompt');

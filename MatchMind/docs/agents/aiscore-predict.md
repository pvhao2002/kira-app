# AiScore prediction job (any browser agent: Claude, ChatGPT, Codex, Gemini, ...)

Predicts the matches the admin picked on MatchMind's **Watchlist** page: once about 10 minutes before kick-off
(`PRE_MATCH`) and once in play after minute 20 (`LIVE`), and stores each prediction in MatchMind. The main agent also
sends the odds it read and the results of picked matches that ended, so the picks settle. Run it every 5 minutes (Claude desktop: scheduled task
`matchmind-aiscore-predict`). The matches come from the fetch job ([aiscore-odds-feed.md](aiscore-odds-feed.md)).
Each run starts fresh: follow this file from the top, finish within 20 minutes, and do nothing when nothing is due.

## 0. Setup and rules

Same as sections 0 and 1 of [aiscore-odds-feed.md](aiscore-odds-feed.md): a browser with a signed-in admin tab of
https://match.kira.id.vn (the user's Chrome, or the agent's own browser where the user signed in once), no API key, never print or store the session token, never solve a Cloudflare check, never
invent data. Report `NOT_SIGNED_IN` or `BLOCKED` and stop when that applies.

**Your agent name** (`AGENT`): `claude`, `chatgpt`, `codex` or `gemini`, always the same one; never another agent's
name (each agent predicts each match once under its own name).

**Your role** (`ROLE`): `main` for `claude`, `helper` for every other agent, unless the request says otherwise. Both
predict (sections 1-3). Only the main agent sends odds and live stats (section 3, step 4) and results (section 4); a
helper skips them, so the same data is not sent twice.

**Your model** (`MODEL`): the model
you are, e.g. `claude-opus-5-5`, `gpt-5.1`, `gemini-3-pro`.

**Calling MatchMind.** Agents that can run JavaScript in a tab use this in a tab of https://match.kira.id.vn
(`METHOD`, `PATH`, `BODY` as each step says; leave out `body` for a GET):

```js
const token = JSON.parse(sessionStorage.getItem('matchmind.session') || '{}').token;
if (!token) 'NOT_SIGNED_IN'; else {
  const r = await fetch(PATH, { method: METHOD, body: BODY === undefined ? undefined : JSON.stringify(BODY),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } });
  ({ status: r.status, body: await r.text() });
}
```

Agents that cannot run JavaScript use the pages named in each step instead.

## 1. What is due

`GET /api/v1/watchlist/due?provider=AGENT` (no JavaScript: page https://match.kira.id.vn/feed, box **Due now**, type
`AGENT`, press **Load**). Each item: `matchId`, `externalMatchId`, `league`, `homeTeam`, `awayTeam`, `startTime`,
`stage` (`PRE_MATCH` or `LIVE`). A match stays due until this agent has stored a prediction of that stage for it.
Empty list: go to step 4.

**Already handled:** an agent with a shell keeps `~/.matchmind/<AGENT>-done.txt`, one line `<externalMatchId> <stage>`
per match it finished: a stored prediction, or a full analysis that ended in `NO_PICK_NO_EDGE` or
`NO_PICK_PRICE_OUT_OF_RANGE`. Skip every due item listed there; append the line as soon as you finish a match. A match
you could not analyse (LIVE before minute 20, no odds on AiScore, page not found) is not finished: it stays due.
(A stored prediction already drops the match from the due list; the file is for the no-picks, which store nothing.)

Take **up to 5 matches per run** (all of them when 5 or fewer are due): `PRE_MATCH` first (they expire at kick-off), then `LIVE`, each by the earliest
`startTime`. Leave the rest: they are still due next run. A match you skip (LIVE before minute 20, postponed, not
found) does not count toward the 5. Keep each match short: screenshots, then the prompt.

## 2. Read the match on AiScore

Open https://www.aiscore.com/match-m/ID with ID the part of `externalMatchId` after `aiscore:`, e.g.
`aiscore:wv78xi1dpmriokr` → https://www.aiscore.com/match-m/wv78xi1dpmriokr (AiScore takes any word after `match-`;
`/match/ID` without it is a 404). If that page does not open, find the match by its teams on
https://www.aiscore.com/YYYYMMDD of its kick-off day, GMT+7.
Take screenshots instead of reading the page as text: they are what the prediction prompt expects as its input
("the odds screenshot", "the Stats screenshot") and they are much faster. Zoom the page out (e.g. 67%) so one
screenshot holds the whole block, and scroll only when a block does not fit.
- `PRE_MATCH`: one screenshot of the odds block (Bet365: 1X2, Asian Handicap, Goals, Corners, opening and pre-match
  rows), plus the line-ups if published.
- `LIVE`: only when the match is in play and past minute 20 (half-time counts). Before minute 20, skip it: it is due
  again next run. Screenshots of the odds block (live row included) and of the **Stats** panel (minute, score,
  possession, shots, shots on target, corners, cards).
Read the numbers you send in section 3 (odds, live stats) off those screenshots.

**Research (the prompt's RESEARCH section):**
- `PRE_MATCH`: always do it, about 2-3 minutes a match. Search the web for the confirmed (or predicted) line-ups,
  injured, suspended and rested players and whether they are first-choice, and what each team plays for. Note each
  fact's source and publication time. Without such a sourced fact the prompt gives edge 0 and no pick, so do not
  skip this step to save time: take fewer matches instead.
- `LIVE`: skip the web search unless a red card or an early substitution needs explaining; the Stats screenshot is
  the input.
- Postponed, cancelled or not found: skip it and say so in the report.

## 3. Predict and store

1. Get the current prediction prompt. Read it again on every run: the admin tunes it.
   - **With a shell** (Claude desktop on the user's Mac): save it to a file and read that file:
     `curl -sSf https://match.kira.id.vn/api/v1/external/prompts/prediction -o <temp dir>/prompt.txt` (public, no key).
     Browser tools withhold long pages of this prompt, so do not read it through the browser when you can do this.
   - **Otherwise:** `GET /api/v1/prompts`, take the item whose `templateType` is `AI_PREDICTION`, then
     `GET /api/v1/prompts/<its id>/for-agent?sharedKey=false` and use its `content` (no JavaScript: open the AI
     prediction prompt on the Prompt Notes page and read its text; never press **Copy for: …**, it rotates that
     provider's key).
2. Follow that prompt to make ONE prediction of this stage from what you read on AiScore: its analysis, selection
   rules and JSON format. **Ignore its DELIVERY section** (the Google Sheet): deliver as below instead.
   In the JSON: `match.externalMatchId` = the due item's `externalMatchId`, `match.startTime` = its `startTime`,
   `predictionType` = the stage.
3. Store it: `POST /api/v1/predictions/import?provider=AGENT&model=MODEL` with the prediction JSON as the body
   (no JavaScript: Import page, Provider `AGENT`, Model `MODEL`, paste `CANNOT_CALL_API`, a line
   `X-Model-Name: MODEL` and the JSON, press **Send**). `201` (or `200` duplicate) means stored. On `400`, fix what
   the field errors name and send once more; otherwise report it.
4. Main agent only (a helper skips this step): also send the match's current odds (and for LIVE its `live` stats), with `league`, `homeTeam` and `awayTeam` exactly as the due list gives them, to `POST /api/v1/matches/feed` as in section 3 of
   the daily fetch, so MatchMind keeps the odds history.

## 4. Results of picked matches that ended (main agent only)

A helper skips this section.

`GET /api/v1/watchlist?from=<now − 24 h>&to=<now − 2 h>` (ISO-8601 UTC). For each match with `watched: true` and
`status` `SCHEDULED` or `LIVE`, look it up on AiScore. If it finished, was postponed or cancelled, send its result to
`POST /api/v1/matches/feed/results` exactly as in the example below (no JavaScript: paste it into
https://match.kira.id.vn/feed and press **Send**):

```json
{"externalMatchId": "aiscore:ndkz6i3lxd0bxq6", "status": "FINISHED", "finalScore": {"home": 2, "away": 1},
 "finalCorners": {"home": 7, "away": 3}, "halfTimeScore": {"home": 1, "away": 0}, "resultAt": "2026-12-14T15:55:00Z"}
```

`status`: `FINISHED` (needs `finalScore`), `POSTPONED` or `CANCELLED` (no scores). `finalCorners`, `halfTimeScore`,
`halfTimeCorners` only when shown; `resultAt` is now in UTC. A result settles the picks, so send only a final score you
read on the page.

## 5. Report

One short block, in the user's language: predictions stored (match, stage, main pick), matches skipped and why, results
sent, and any problem (`NOT_SIGNED_IN`, `BLOCKED`, rejected requests with their code). Close the AiScore tabs you
opened; never close the user's MatchMind tab.

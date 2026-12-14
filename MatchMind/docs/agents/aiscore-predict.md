# AiScore prediction job (any browser agent: Claude, ChatGPT, Codex, Gemini, ...)

Predicts the matches the admin picked on MatchMind's **Watchlist** page **before kick-off only** (`PRE_MATCH`), once
per match, and stores each prediction in MatchMind. The main agent also sends the odds it read. Run it **every hour**
(Claude desktop: scheduled task `matchmind-aiscore-predict`): each run predicts every picked match that kicks off before
the next run. Results are another job: [aiscore-results.md](aiscore-results.md). The matches come from the fetch job
([aiscore-odds-feed.md](aiscore-odds-feed.md)). Each run starts fresh: follow this file from the top, finish within
50 minutes, and do nothing when nothing is due.

## 0. Setup and rules

Same as sections 0 and 1 of [aiscore-odds-feed.md](aiscore-odds-feed.md): a browser with a signed-in admin tab of
https://match.kira.id.vn (the user's Chrome, or the agent's own browser where the user signed in once), no API key, never print or store the session token, never solve a Cloudflare check, never
invent data. Report `NOT_SIGNED_IN` or `BLOCKED` and stop when that applies.

**Your agent name** (`AGENT`): `claude`, `chatgpt`, `codex` or `gemini`, always the same one; never another agent's
name (each agent predicts each match once under its own name).

**Your role** (`ROLE`): `main` for `claude`, `helper` for every other agent, unless the request says otherwise. Both
predict (sections 1-3). Only the main agent sends odds and live stats (section 3, step 4); a helper skips them, so the
same data is not sent twice.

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

`GET /api/v1/watchlist?from=<now>&to=<now + 75 minutes>` (ISO-8601 UTC). Due: every match with `watched: true` and
`status` `SCHEDULED` (each has `externalMatchId`, `league`, `homeTeam`, `awayTeam`, `startTime`); its stage is always
`PRE_MATCH`. The 75 minutes overlap the next hourly run by 15, so a late run misses nothing; the done list below keeps
the overlap from being predicted twice.

**Predict once:** an agent with a shell keeps `~/.matchmind/<AGENT>-done.txt`, one line `<externalMatchId> PRE_MATCH`
per match it finished: a stored prediction, or a full analysis that ended in `NO_PICK_NO_EDGE` or
`NO_PICK_PRICE_OUT_OF_RANGE`. Skip every match listed there; append the line as soon as you finish a match. A match you
could not analyse (no odds on AiScore, page not found, postponed) is not written there.

Nothing left: end at once with the one line "Không có trận nào cần dự đoán." Check this first, before anything else
in a run, so an idle run costs almost nothing. Otherwise take **all** of them, the earliest kick-off first. If 50
minutes are not enough, stop there and list the matches left in the report (they kick off before the next run).

## 2. Read the match on AiScore

Open https://www.aiscore.com/match-m/ID with ID the part of `externalMatchId` after `aiscore:`, e.g.
`aiscore:wv78xi1dpmriokr` → https://www.aiscore.com/match-m/wv78xi1dpmriokr (AiScore takes any word after `match-`;
`/match/ID` without it is a 404). If that page does not open, find the match by its teams on
https://www.aiscore.com/YYYYMMDD of its kick-off day, GMT+7.
Take screenshots instead of reading the page as text: they are what the prediction prompt expects as its input
("the odds screenshot", "the Stats screenshot") and they are much faster. Zoom the page out (e.g. 67%) so one
screenshot holds the whole block, and scroll only when a block does not fit.
One screenshot of the odds block (Bet365: 1X2, Asian Handicap, Goals, Corners, opening and pre-match rows), plus the
line-ups if published. Read the odds you send in section 3 off that screenshot.

**Research (the prompt's RESEARCH section):**
- Always do it, about 2-3 minutes a match. Search the web for the confirmed (or predicted) line-ups,
  injured, suspended and rested players and whether they are first-choice, and what each team plays for. Note each
  fact's source and publication time. Without such a sourced fact the prompt gives edge 0 and no pick, so do not
  skip this step to save time.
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
4. Main agent only (a helper skips this step): also send the match's current odds with `league`, `homeTeam` and `awayTeam` exactly as the due list gives them, to `POST /api/v1/matches/feed` as in section 3 of
   the daily fetch, so MatchMind keeps the odds history.

## 4. Results

Not this job: [aiscore-results.md](aiscore-results.md) sends the results of every overdue match twice a day.

## 5. Report

One short block, in the user's language: predictions stored (match, stage, main pick), matches skipped and why, and any
problem (`NOT_SIGNED_IN`, `BLOCKED`, rejected requests with their code). Close the AiScore tabs you
opened; never close the user's MatchMind tab.

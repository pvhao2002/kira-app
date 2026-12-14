# AiScore results: finish every overdue match (any browser agent: Claude, Codex, Gemini, ...)

Sends the final score of every MatchMind match whose kick-off has passed but that has no result yet, read from
AiScore, so the predictions on it settle. Run it twice a day (Claude desktop: scheduled task `matchmind-aiscore-results`,
07:00 and 12:00 GMT+7), or by hand. Each run starts fresh: follow this file from the top and finish within 20 minutes.
The prediction job ([aiscore-predict.md](aiscore-predict.md)) does not send results; this job does.

## 0. Setup and rules

Same as sections 0 and 1 of [aiscore-odds-feed.md](aiscore-odds-feed.md): the user's Chrome with a signed-in admin tab
of https://match.kira.id.vn, no API key, never print or store the session token, never solve a Cloudflare check,
never invent a score. Report `NOT_SIGNED_IN` or `BLOCKED` and stop when that applies. A result settles the picks on the
match, so send only a score you read on AiScore for that exact match.

## 1. What is overdue

In the signed-in tab: `GET /api/v1/matches?overdue=true&size=200` (more pages while `meta.totalPages` says so). Each row
has `id`, `providerName`, `externalMatchId`, `startTime`, `homeTeam`, `awayTeam`, `league`. Nothing overdue: end at
once with the one line "Không có trận nào cần cập nhật kết quả."

## 2. Read the scores on AiScore

Group the rows by kick-off day in GMT+7 and open each day's page once, https://www.aiscore.com/YYYYMMDD. Read the
day's matches from the page's data with JavaScript and return only short lines, never the whole data:

```js
const md = document.querySelector('.vue-recycle-scroller').__vue__.$root.$store.state.football['home-new'].matchesData;
const ids = ['ndkz6i3lxd0bxq6' /* the ids after "aiscore:" of this day's rows */];
ids.map(id => { const m = md.matchesMap[id];
  return m ? [id, m.statusId, m.homeScores.join(','), m.awayScores.join(',')].join('|') : id + '|missing'; });
```

- `statusId`: `8` finished; `12` cancelled; `9` or `13` postponed (delayed, to be decided); `2`-`7` still in play and
  `1` not started: leave those for the next run; `10`/`11` interrupted or abandoned: leave and report.
- Scores are arrays: `[0]` the score after 90 minutes (send this one, never the extra-time or penalty score in `[5]`
  and `[6]`), `[1]` half-time, `[2]` red cards, `[3]` yellow cards, `[4]` corners. When `[2]`, `[3]` and `[4]` are 0
  for both teams AiScore has no stats for the match: send no corners.
- A row whose provider is not `aiscore` (an agent's own match, e.g. `claude`, `meta-ai`): find it on that day's page by
  its teams (`md.teamsMap[m.homeTeam.id].name`) and kick-off time; if you cannot tell it apart, leave it and report.

## 3. Send the results

From the signed-in tab, one request per match:
- `aiscore` rows: `POST /api/v1/matches/feed/results`

  ```json
  {"externalMatchId": "aiscore:ndkz6i3lxd0bxq6", "status": "FINISHED", "finalScore": {"home": 2, "away": 1},
   "halfTimeScore": {"home": 1, "away": 0}, "finalCorners": {"home": 7, "away": 3}, "resultAt": "<now, UTC>"}
  ```

- other rows: `POST /api/v1/matches/<id>/result` with the same fields (no `externalMatchId`, no `resultAt`) and
  `"reason": "Final score read on AiScore (90 minutes)"`.

`POSTPONED` and `CANCELLED` carry no scores. Check each response: `200` is done; note anything else with its `code`.

## 4. Report

A few lines in the user's language: how many rows were overdue, how many results were sent (finished, postponed,
cancelled), how many picks settled, what was left (still in play, interrupted, not found) and any rejected request
with its code.

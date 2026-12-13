# AiScore fetch: one day's matches with odds (any browser agent: Claude, Codex, Gemini, ...)

For an AI agent that controls the user's Chrome (Claude in Chrome, Codex with a browser tool attached to the user's
Chrome, Gemini in Chrome, ...). Run it once a day (Claude desktop: scheduled task `matchmind-aiscore-feed`, 20:00), or by
hand. It loads one day's matches that have odds into MatchMind, where the admin picks the leagues and matches to
predict (Watchlist page). Predicting is another job: [aiscore-predict.md](aiscore-predict.md). Each run starts fresh:
follow this file from the top. Finish within 60 minutes; skip what does not fit and say so in the report.

**Which day (`DAY`).** The day the request names: "today" / "hôm nay", "tomorrow" / "ngày mai", or a date. When it
names none, `DAY` is tomorrow. Days are in GMT+7.

## 0. Setup (once, by the user)

No API key. The agent works in the user's own Chrome:
- Chrome is open, with the agent's browser extension or connection active.
- One tab of https://match.kira.id.vn is signed in as an admin. MatchMind ends a session after at most 24 hours: sign
  in again then.
- The computer stays awake. An agent that opens its own, separate browser (not the user's Chrome) has no MatchMind
  session and is usually stopped by AiScore's Cloudflare check: connect it to the user's Chrome instead.

## 1. Rules

- Talk to MatchMind only from a signed-in tab of https://match.kira.id.vn, in one of the two ways of section 3. Never
  print, copy or store the session token, and never type a password. If no tab is signed in, stop and report
  `NOT_SIGNED_IN`.
- AiScore passes its Cloudflare check by itself after a few seconds in the user's Chrome; never try to solve a challenge
  yourself. If AiScore stays on "Verifying you are human" for 30 seconds, stop and report `BLOCKED`.
- Never invent a match, a team, a line, a price, a score or a stat. Send only what the page shows.
- Read-only on AiScore: no sign-in, no clicks on ads or bets.

## 2. Collect from AiScore (Football)

Open the football page of `DAY`, https://www.aiscore.com/YYYYMMDD, e.g. https://www.aiscore.com/20261214. Take every
match of that day that shows odds and has not been postponed or cancelled. When `DAY` is today, also skip the matches
that have already finished. A match without odds is skipped (MatchMind refuses a new match without odds).

For each match:
- `externalMatchId`: `aiscore:` + the last part of the match link
  (`https://www.aiscore.com/match-arsenal-chelsea/ndkz6i3lxd0bxq6` → `aiscore:ndkz6i3lxd0bxq6`).
- `league`: the place and the name, as the league's header row shows them: `<country or region>: <league name>`
  (`Italy: Serie C`, `England: Premier League`, `International: International Friendly`). Always this form: the
  Watchlist follows a league by this exact name.
- `homeTeam` (listed first), `awayTeam`.
- `leagueLogo`, `homeLogo`, `awayLogo` (optional): the image links AiScore shows for the league and the teams, as they
  are (`https://img0.aiscore.com/football/team/....png!w80`). Only `https://imgN.aiscore.com/` links are accepted.
- `startTime`: kick-off in UTC, ISO-8601 ending in `Z`. AiScore shows the browser's time zone (GMT+7 here):
  subtract 7 hours (21:00 on 14 Dec GMT+7 → `2026-12-14T14:00:00Z`).
- `status`: `SCHEDULED` before kick-off, `LIVE` if it is already in play (possible when `DAY` is today).
- `odds`: the current main line of each market shown, at most one item per market, Bet365 if listed, otherwise the
  first bookmaker (always the same one for a match):
  - `1X2`: `homeOdds`, `drawOdds`, `awayOdds` (no `line`).
  - `AH`: `line` quoted for the HOME team (-0.75 = home gives 0.75), `homeOdds`, `awayOdds`.
  - `OU`: `line`, `overOdds`, `underOdds`.
  - `CORNER_AH`, `CORNER_OU`: the same way, only if shown.
  Prices are decimal. Convert: Hong Kong h → h + 1; Malay m > 0 → m + 1, m < 0 → 1 + 1/|m|; Indonesian i ≥ 1 → i + 1,
  i ≤ -1 → 1 + 1/|i|. Split lines: `0/0.5` → 0.25, `2.5/3` → 2.75. If a live market is suspended, leave it out.
- `live`: only for a match already in play (see [aiscore-predict.md](aiscore-predict.md)); leave it out here.

Prefer the match list with odds shown over opening each match; open a match page only when the list does not show the odds.

## 3. Send matches (batches of at most 30)

Build the request body below, then send it in one of two ways. Both use the admin's session of the MatchMind tab.

**Way A: the page form (any agent).** Open https://match.kira.id.vn/feed, paste the body into the JSON box, press
**Send** and read the text that appears under it:
`OK received=… created=… updated=… oddsAdded=… liveUpdated=… rejected=…`, then one `REJECTED #<index> <externalMatchId>
<code> <message> (<field>: <problem>)` line per rejected match, or `ERROR <status> <code> <message>`.
`ERROR 401` means the tab is not signed in (`NOT_SIGNED_IN`).

**Way B: JavaScript in the page (agents that can run JavaScript in a tab, faster).** In a tab of
https://match.kira.id.vn run this, `BODY` being the request body. A new tab gets the session from the open signed-in
tab within a second; if `token` is still missing, report `NOT_SIGNED_IN`.

```js
const BODY = { matches: [ /* ... */ ] };
const token = JSON.parse(sessionStorage.getItem('matchmind.session') || '{}').token;
if (!token) 'NOT_SIGNED_IN'; else {
  const r = await fetch('/api/v1/matches/feed', { method: 'POST', body: JSON.stringify(BODY),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } });
  ({ status: r.status, body: await r.json() });
}
```

The JSON answer is `{received, created, updated, oddsAdded, liveUpdated, rejected[]}` (the same numbers as Way A).

Request body example (the integration test `MatchOddsFeedIT` posts this exact example):

```json
{
  "matches": [
    {"externalMatchId": "aiscore:ndkz6i3lxd0bxq6", "league": "England: Premier League",
     "homeTeam": "Arsenal", "awayTeam": "Chelsea", "startTime": "2026-12-14T14:00:00Z", "status": "SCHEDULED",
     "odds": [
       {"market": "1X2", "homeOdds": 2.10, "drawOdds": 3.40, "awayOdds": 3.50},
       {"market": "AH", "line": -0.25, "homeOdds": 1.95, "awayOdds": 1.95},
       {"market": "OU", "line": 2.5, "overOdds": 1.90, "underOdds": 2.00}
     ]}
  ]
}
```

Each rejected match has a `code` and field errors: fix what you read wrongly and resend that match once; otherwise
report it.

## 4. Report

End with one short block: `DAY`, matches sent, created, updated, odds snapshots added, leagues seen, and
every rejection or problem (`NOT_SIGNED_IN`, `BLOCKED`, rejected matches with their code). Close the Chrome tabs you opened.

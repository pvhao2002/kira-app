-- After V45 almost every PRE_MATCH run ended in NO_PICK_NO_EDGE: users send only the odds screenshot (LIVE: odds and
-- Stats), and the prompt let the agent use INDEPENDENT DATA only "when supplied". The agent now looks it up itself
-- (RESEARCH): line-ups, absences, form, standings, schedule, corner averages, live xG. Every fact needs a source.
-- Team news the price may not hold yet counts as a reason for an edge; form, xG and standings alone do not (the
-- bookmaker prices them), so the V45 thresholds stay. The user is never asked for more than the screenshots.
-- Prod 2026-12-02 (151 settled picks): rank 2 picks hit 41% vs the market's 52% (ROI -26%, n 51), and picks the agent
-- rated 0.20 or more above the market hit about 40% vs 50% (n 29). So: rank 1 only, and edge at most 0.20 (a bigger
-- gap is usually a misread line, side or settlement basis).
-- All or nothing, like V45: a template is rewritten only when every old text below is in it (an admin-edited prompt
-- keeps its text). Check after deploy:
-- SELECT id, version, position('RESEARCH - FIND THE INDEPENDENT DATA YOURSELF' IN content) > 0 FROM prompt_templates WHERE template_type = 'AI_PREDICTION';
-- The version bump records a new version (V16 trigger). Keep dollar-brace pairs out of this file: Flyway would read
-- them as placeholders.

UPDATE prompt_templates t
SET content = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(t.content, v.input_old, v.input_new), v.reason_old, v.reason_new), v.corners_old, v.corners_new), v.pre4_old, v.pre4_new), v.pre5_old, v.pre5_new), v.live2_old, v.live2_new), v.pre_notes_old, v.pre_notes_new), v.step7_old, v.step7_new), v.keep_old, v.keep_new), v.rank2_old, v.rank2_new),
    version = t.version + 1,
    updated_at = now()
FROM (SELECT $q0$- OPTIONAL INDEPENDENT DATA, what the odds do not already contain: confirmed line-ups and missing players, form
  of the last 5-10 matches (goals and xG for and against, home and away), standings and what each team plays for,
  rest days and the next fixture, average corners of both teams; for LIVE also xG, dangerous attacks and big
  chances. Send live xG and dangerous attacks in "stats.extra" as the LIVE example shows.$q0$ AS input_old,
       $q0$- That is all the user sends: the odds screenshot for PRE_MATCH, the odds and Stats screenshots for LIVE. Never ask
  the user for anything more.
- INDEPENDENT DATA, what the odds do not already contain, you find yourself: see RESEARCH.

RESEARCH - FIND THE INDEPENDENT DATA YOURSELF (PRE_MATCH and LIVE, before the analysis steps)
Search the web (news, club and league sites, line-up and statistics sites) for both teams:
- the confirmed line-ups, or the predicted ones when they are not out yet; injured, suspended and rested players,
  and whether each is first-choice;
- form of the last 5-10 matches: goals and xG for and against, home and away;
- standings and what each team plays for (title, Europe, relegation, nothing), rest days, the previous and the next
  fixture (rotation risk);
- average corners for and against of both teams;
- LIVE: also live xG, dangerous attacks and big chances when the Stats screenshot does not show them. Send them in
  "stats.extra" as the LIVE example shows.
Write in metadata.notes the source (site) and publication time of every fact you use. A fact without a source, or
one you are not sure belongs to this match, does not count; never invent one. If you cannot search the web, go on
without INDEPENDENT DATA. Weigh what you find: team news (a first-choice player out, a rotated line-up, nothing to
play for) is what the odds most often have not priced yet, and absences known for weeks already are. Form, xG and
standings are mostly in the price: use them to size an adjustment, never as the reason for one.$q0$ AS input_new,
       $q1$c. Name the reason. A gap to the market counts only when you can name an input the odds do not already contain:
   INDEPENDENT DATA (a line-up change or missing key player, recent form or xG, rest days, what a team plays for)
   or, for LIVE, the live statistics (shots on target, xG, dangerous attacks, a red card). Write that input and how
   much it moved your expected goals in metadata.notes. With no such input, edge = 0.$q1$ AS reason_old,
       $q1$c. Name the reason. A gap to the market counts only when you can name an input the odds do not already contain:
   team news from RESEARCH with its source (a first-choice player out, a rotated line-up, rest days, what a team
   plays for) or, for LIVE, the live statistics (shots on target, xG, dangerous attacks, a red card). Form, xG and
   standings alone do not count. Write that input, its source and how much it moved your expected goals in
   metadata.notes. With no such input, edge = 0.$q1$ AS reason_new,
       $q2$f. Corner markets (CORNER_AH, CORNER_OU) only when the average corners of both teams were supplied.$q2$ AS corners_old,
       $q2$f. Corner markets (CORNER_AH, CORNER_OU) only when you found the average corners of both teams (RESEARCH).$q2$ AS corners_new,
       $q3$Sau đó chỉ điều chỉnh các con số này theo INDEPENDENT DATA (đội hình,
   chấn thương, phong độ/xG, lịch thi đấu, động lực) nếu được cung cấp, và ghi mức điều chỉnh trong
   metadata.notes.$q3$ AS pre4_old,
       $q3$Sau đó chỉ điều chỉnh các con số này theo INDEPENDENT DATA bạn tự tìm ở
   RESEARCH (đội hình, chấn thương, lịch thi đấu, động lực; phong độ/xG chỉ để định mức), và ghi mức điều chỉnh
   cùng nguồn trong metadata.notes.$q3$ AS pre4_new,
       $q4$Không có
   INDEPENDENT DATA thì mô phỏng chỉ lặp lại thị trường: trả NO_PICK_NO_EDGE.$q4$ AS pre5_old,
       $q4$Không tìm
   được tin về đội có nguồn ở RESEARCH (đội hình, lịch thi đấu, động lực) thì mô phỏng chỉ lặp lại thị trường: trả NO_PICK_NO_EDGE.$q4$ AS pre5_new,
       $q5$Dùng dữ liệu được cung cấp, bỏ qua chỉ số thiếu$q5$ AS live2_old,
       $q5$Dùng dữ liệu trên ảnh và dữ liệu có nguồn ở RESEARCH, bỏ qua chỉ số thiếu$q5$ AS live2_new,
       $q6$"notes": "Confirmed line-up: both first-choice away centre-backs$q6$ AS pre_notes_old,
       $q6$"notes": "Confirmed line-up (away club's site, published 14:00 UTC, after the odds were captured): both first-choice away centre-backs$q6$ AS pre_notes_new,
       $q7$7. Pick at most TWO selections (rank 1 and rank 2), only as SELECTION RULES below says.$q7$ AS step7_old,
       $q7$7. Pick at most ONE selection (rank 1), only as SELECTION RULES below says.$q7$ AS step7_new,
       $q8$d. Keep a candidate only when edge >= 0.10 and R >= 0.03.$q8$ AS keep_old,
       $q8$d. Keep a candidate only when edge >= 0.10, edge <= 0.20 and R >= 0.03. An edge above 0.20 is almost always a
   misread line, side, settlement basis or score at capture: re-check them; if it is still above 0.20, skip it.$q8$ AS keep_new,
       $q9$e. Rank 2 only when it is also kept and in another market than rank 1. Otherwise send rank 1 alone.$q9$ AS rank2_old,
       $q9$e. Send rank 1 alone, never a rank 2: our rank 2 picks lost to the market.$q9$ AS rank2_new) v
WHERE t.template_type = 'AI_PREDICTION'
  AND position(v.input_old IN t.content) > 0
  AND position(v.reason_old IN t.content) > 0
  AND position(v.corners_old IN t.content) > 0
  AND position(v.pre4_old IN t.content) > 0
  AND position(v.pre5_old IN t.content) > 0
  AND position(v.live2_old IN t.content) > 0
  AND position(v.pre_notes_old IN t.content) > 0
  AND position(v.step7_old IN t.content) > 0
  AND position(v.keep_old IN t.content) > 0
  AND position(v.rank2_old IN t.content) > 0
  AND position('RESEARCH - FIND THE INDEPENDENT DATA YOURSELF' IN t.content) = 0;

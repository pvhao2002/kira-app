-- 1/3. Run before migrate_compact_event_odds.sql and migrate_match_data_index_cleanup.sql.
--
-- AiScore identifies teams and leagues by external_id. The unique key was on the NAME, so two different
-- "Premier League" / "Arsenal" were stored as one row. Identity moves to external_id; the name keeps a plain index.
--
-- Preconditions: MySQL 8, target schema selected, backup taken, migrate_leagues_teams_events_aiscore_fields.sql applied.
-- Stop every writer (kira-queue, kira-queue-v2, kira-producer, kira-gateway, kira-schema) first, and start only the
-- new versions after all three scripts: the new crawl code needs the name to be non-unique, and kira-schema
-- (ddl-auto: update) would otherwise try to build the new columns and keys itself.
-- Backfill: rows sharing one external_id (a renamed team) are merged into the lowest id.
-- NOT repairable here: events already linked to the wrong team/league of the same name. Re-crawl those dates.
-- Safe to run again.

set session sql_mode = concat_ws(',', @@session.sql_mode, 'STRICT_TRANS_TABLES');
set session group_concat_max_len = 10000;

update teams set external_id = null where trim(external_id) = '';
update leagues set external_id = null where trim(external_id) = '';

-- ---- merge duplicated teams -------------------------------------------------------------------------------------
drop temporary table if exists team_merge;
create temporary table team_merge
(
    old_id  int primary key,
    keep_id int not null
)
select t.team_id as old_id, k.keep_id
from teams t
         join (select external_id, min(team_id) as keep_id
               from teams
               where external_id is not null
               group by external_id
               having count(*) > 1) k on k.external_id = t.external_id
where t.team_id <> k.keep_id;

update events e join team_merge m on m.old_id = e.home_id set e.home_id = m.keep_id;
update events e join team_merge m on m.old_id = e.away_id set e.away_id = m.keep_id;
-- soccer_team_recent_stat rows of the removed ids go with them (on delete cascade); that table is recomputed.
delete t from teams t join team_merge m on m.old_id = t.team_id;

-- ---- merge duplicated leagues -----------------------------------------------------------------------------------
drop temporary table if exists league_merge;
create temporary table league_merge
(
    old_id  int primary key,
    keep_id int not null
)
select l.league_id as old_id, k.keep_id
from leagues l
         join (select external_id, min(league_id) as keep_id
               from leagues
               where external_id is not null
               group by external_id
               having count(*) > 1) k on k.external_id = l.external_id
where l.league_id <> k.keep_id;

update events e join league_merge m on m.old_id = e.league_id set e.league_id = m.keep_id;
update leagues k
    join (select m.keep_id, max(o.is_main) as is_main
          from league_merge m
                   join leagues o on o.league_id = m.old_id
          group by m.keep_id) x on x.keep_id = k.league_id
set k.is_main = greatest(coalesce(k.is_main, 0), coalesce(x.is_main, 0));
delete l from leagues l join league_merge m on m.old_id = l.league_id;

-- ---- indexes ----------------------------------------------------------------------------------------------------
set @ddl := (select if(count(*) = 0, 'alter table teams add unique key uk_teams_external_id (external_id)', 'select 1')
             from information_schema.statistics
             where table_schema = database() and table_name = 'teams' and index_name = 'uk_teams_external_id');
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;

set @ddl := (select if(count(*) = 0, 'alter table teams add index idx_teams_name (team_name)', 'select 1')
             from information_schema.statistics
             where table_schema = database() and table_name = 'teams' and index_name = 'idx_teams_name');
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;

set @ddl := (select if(count(*) = 0, 'alter table leagues add unique key uk_leagues_external_id (external_id)', 'select 1')
             from information_schema.statistics
             where table_schema = database() and table_name = 'leagues' and index_name = 'uk_leagues_external_id');
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;

set @ddl := (select if(count(*) = 0, 'alter table leagues add index idx_leagues_name (league_name)', 'select 1')
             from information_schema.statistics
             where table_schema = database() and table_name = 'leagues' and index_name = 'idx_leagues_name');
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;

-- Drop every other name-only index, whatever Hibernate or script.sql called it (uk_team_name, UK_<hash>, ...).
set @ddl := (select coalesce(concat('alter table teams ', group_concat(concat('drop index `', x.idx, '`') separator ', ')), 'select 1')
             from (select index_name as idx
                   from information_schema.statistics
                   where table_schema = database() and table_name = 'teams' and index_name <> 'idx_teams_name'
                   group by index_name
                   having group_concat(column_name order by seq_in_index) = 'team_name') x);
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;

set @ddl := (select coalesce(concat('alter table leagues ', group_concat(concat('drop index `', x.idx, '`') separator ', ')), 'select 1')
             from (select index_name as idx
                   from information_schema.statistics
                   where table_schema = database() and table_name = 'leagues' and index_name <> 'idx_leagues_name'
                   group by index_name
                   having group_concat(column_name order by seq_in_index) = 'league_name') x);
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;

-- 2/3. Cluster the odds tables by event and drop the surrogate ids, audit columns and redundant indexes.
--
-- Every reader and writer reaches event_odds_timeline by event_id, so the primary key (event_id, market, seq) replaces
-- odds_id and all four secondary indexes. event_odds keeps one secondary index, for the score matcher.
--
-- Preconditions: MySQL 8, target schema selected, backup taken, migrate_event_odds_timeline_goal.sql applied, all
-- writers stopped (see 1/3). Free disk: the size of the NEW timeline table on top of the old one, plus one event_odds.
-- Run with a client that understands DELIMITER (mysql, Workbench, IntelliJ).
-- A row with a null market/type, or a price over 9999.99, stops the script with an error; fix the row and run again.
-- Safe to run again: the timeline copy continues after the last committed batch.
-- Rollback for the timeline: rename event_odds_timeline_old back and deploy the previous services.

set session sql_mode = concat_ws(',', @@session.sql_mode, 'STRICT_TRANS_TABLES');
set session group_concat_max_len = 10000;

-- ---- event_odds: one rebuild ------------------------------------------------------------------------------------
set @drops := (select group_concat(distinct concat('drop index `', index_name, '`') separator ', ')
               from information_schema.statistics
               where table_schema = database() and table_name = 'event_odds' and index_name <> 'PRIMARY');
set @ddl := (select if(count(*) = 0, 'select 1', concat(
        'alter table event_odds ',
        coalesce(concat(@drops, ', '), ''),
        'drop primary key, drop column odds_id, drop column created_at, ',
        'modify column market enum (''hdc'', ''ou'', ''corner'') not null after event_id, ',
        'modify column type enum (''open'', ''pre-match'', ''half-time'') not null after market, ',
        'modify column price_a decimal(6, 2), modify column price_b decimal(6, 2), ',
        'add primary key (event_id, market, type), ',
        'add index idx_event_odds_line_price (market, type, line, price_a, price_b)'))
             from information_schema.columns
             where table_schema = database() and table_name = 'event_odds' and column_name = 'odds_id');
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;

-- ---- event_odds_timeline: copy in batches, then swap ------------------------------------------------------------
drop procedure if exists compact_event_odds_timeline;
delimiter $$
create procedure compact_event_odds_timeline()
begin
    declare last_id bigint default 0;
    declare next_id bigint;

    if exists (select 1
               from information_schema.columns
               where table_schema = database() and table_name = 'event_odds_timeline' and column_name = 'odds_id') then

        create table if not exists event_odds_timeline_new
        (
            event_id     bigint                       not null,
            market       enum ('hdc', 'ou', 'corner') not null,
            seq          smallint unsigned            not null comment 'row number inside the event, only makes the key unique',
            line         varchar(25),
            price_a      decimal(6, 2),
            price_b      decimal(6, 2),
            goal         varchar(25) null comment 'score at the odds timestamp, e.g. 1-0',
            match_minute varchar(10) comment 'e.g. HT, 45+, 60',
            crawled_at   datetime,
            primary key (event_id, market, seq)
        ) engine = InnoDB
          row_format = dynamic;

        -- each committed batch holds whole events, so the highest copied event is complete
        select coalesce(max(event_id), 0) into last_id from event_odds_timeline_new;

        copy_loop:
        loop
            select max(x.event_id)
            into next_id
            from (select distinct event_id
                  from event_odds_timeline
                  where event_id > last_id
                  order by event_id
                  limit 500) x;
            if next_id is null then
                leave copy_loop;
            end if;

            start transaction;
            insert into event_odds_timeline_new (event_id, market, seq, line, price_a, price_b, goal, match_minute, crawled_at)
            select event_id, market,
                   row_number() over (partition by event_id, market order by crawled_at, odds_id) - 1,
                   line, price_a, price_b, goal, match_minute, crawled_at
            from event_odds_timeline
            where event_id > last_id and event_id <= next_id;
            commit;

            set last_id = next_id;
        end loop;

        rename table event_odds_timeline to event_odds_timeline_old,
                     event_odds_timeline_new to event_odds_timeline;
    end if;
end$$
delimiter ;
call compact_event_odds_timeline();
drop procedure compact_event_odds_timeline;

-- The old table still uses its disk. Compare the counts, then drop it by hand:
--   select (select count(*) from event_odds_timeline_old) as old_rows, (select count(*) from event_odds_timeline) as new_rows;
--   drop table event_odds_timeline_old;

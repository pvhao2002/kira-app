-- 3/3. Drop indexes no query uses, add the ones the producer needs, fix event_claim and event_result.
--
-- An index is dropped only if it is a prefix of another key or no SQL in the services filters or sorts by it.
-- Preconditions: MySQL 8, target schema selected, writers stopped (see 1/3).
-- Run with a client that understands DELIMITER. Safe to run again.

set session sql_mode = concat_ws(',', @@session.sql_mode, 'STRICT_TRANS_TABLES');

drop procedure if exists set_index;
delimiter $$
-- cols null = drop the index if it exists; otherwise add it if it is missing
create procedure set_index(in tbl varchar(64), in idx varchar(64), in cols varchar(255))
begin
    declare idx_parts int;
    select count(*) into idx_parts
    from information_schema.statistics
    where table_schema = database() and table_name = tbl and index_name = idx;

    set @ddl := case
                    when cols is null and idx_parts > 0 then concat('alter table `', tbl, '` drop index `', idx, '`')
                    when cols is not null and idx_parts = 0 then concat('alter table `', tbl, '` add index `', idx, '` ', cols)
                    else 'select 1' end;
    prepare stmt from @ddl;
    execute stmt;
    deallocate prepare stmt;
end$$
delimiter ;

-- events: the schedulers filter status_id + event_date, which had no index
call set_index('events', 'idx_events_status_id_date', '(status_id, event_date)');
call set_index('events', 'idx_events_league_date', '(league_id, event_date)');
call set_index('events', 'idx_events_status_date_id', null);
call set_index('events', 'idx_events_date_home', null);
call set_index('events', 'idx_events_date_away', null);
call set_index('events', 'idx_event_date_event_name', null);
call set_index('events', 'idx_league_date_name', null);
call set_index('events', 'idx_home_away', null);

-- prefix of, or equal to, another key on the same table
call set_index('event_claim', 'idx_event_claim_event_status', null);
call set_index('event_incident', 'idx_event_id', null);
call set_index('event_crawl_failed', 'idx_event_fail', null);
call set_index('crawl_date', 'idx_status', null);
call set_index('crawl_date', 'idx_crawl_date_status', null);
call set_index('users', 'idx_users_username', null);

-- never filtered or sorted by
call set_index('event_claim', 'idx_claimed_by_claimed_at', null);
call set_index('event_result', 'event_result_idx_ft_str', null);

drop procedure set_index;

-- event_claim: kira-queue writes status 'skipped' and a description; both were missing from the SQL scripts
set @ddl := (select if(count(*) = 0, 'alter table event_claim add column description text null after claimed_by', 'select 1')
             from information_schema.columns
             where table_schema = database() and table_name = 'event_claim' and column_name = 'description');
prepare stmt from @ddl; execute stmt; deallocate prepare stmt;
alter table event_claim
    modify column status enum ('processing', 'completed', 'failed', 'skipped') not null default 'processing';

-- event_result: AiScore has no corners/cards for many small leagues. A total of unknown values is unknown, not 0.
-- Corners already stored as 0 because AiScore sent a negative "no data" value cannot be told apart from a real 0
-- here: re-crawl those dates.
alter table event_result
    modify column ht_total_goal tinyint unsigned generated always as (ht_home_goal + ht_away_goal) stored,
    modify column ft_total_goal tinyint unsigned generated always as (ft_home_goal + ft_away_goal) stored,
    modify column ht_total_corner tinyint unsigned generated always as (ht_home_corner + ht_away_corner) stored,
    modify column ft_total_corner tinyint unsigned generated always as (ft_home_corner + ft_away_corner) stored,
    modify column ht_total_yellow_card tinyint unsigned generated always as (ht_home_yellow_card + ht_away_yellow_card) stored,
    modify column ft_total_yellow_card tinyint unsigned generated always as (ft_home_yellow_card + ft_away_yellow_card) stored,
    modify column ht_total_foul tinyint unsigned generated always as (ht_home_foul + ht_away_foul) stored,
    modify column ft_total_foul tinyint unsigned generated always as (ft_home_foul + ft_away_foul) stored,
    modify column ht_total_offside tinyint unsigned generated always as (ht_home_offside + ht_away_offside) stored,
    modify column ft_total_offside tinyint unsigned generated always as (ft_home_offside + ft_away_offside) stored,
    modify column ht_total_shot tinyint unsigned generated always as (ht_home_total_shot + ht_away_total_shot) stored,
    modify column ft_total_shot tinyint unsigned generated always as (ft_home_total_shot + ft_away_total_shot) stored,
    modify column ht_total_shot_on_target tinyint unsigned generated always as (ht_home_shot_on_target + ht_away_shot_on_target) stored,
    modify column ft_total_shot_on_target tinyint unsigned generated always as (ft_home_shot_on_target + ft_away_shot_on_target) stored;

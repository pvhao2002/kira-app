-- Store the odds line as a number instead of the AiScore label.
--
-- hdc keeps the home handicap: "-0.5/1#+0.5/1" becomes -0.75, "0#0" becomes 0. The away side is always the opposite
-- sign, so nothing is lost. ou and corner keep the total. 3 bytes a row instead of up to 16, and lines sort and compare
-- as numbers.
--
-- Preconditions: MySQL 8, target schema selected, backup taken, migrate_compact_event_odds.sql applied, writers stopped
-- and deployed again with the matching version (older writers send labels, which the number column rejects).
-- Each statement rebuilds or updates the whole table: on a filled event_odds_timeline allow time and free disk for a copy.
-- An unreadable line stops the script with an error; fix the row and run again. Safe to run again.

set session sql_mode = concat_ws(',', @@session.sql_mode, 'STRICT_TRANS_TABLES');

update event_odds
set line = if(trim(line) = '', null, cast(
        if(left(trim(line), 1) = '-', -1, 1)
            * (substring_index(trim(leading '+' from trim(leading '-' from substring_index(trim(line), '#', 1))), '/', 1)
             + substring_index(trim(leading '+' from trim(leading '-' from substring_index(trim(line), '#', 1))), '/', -1)) / 2
        as decimal(5, 2)))
where line like '%#%' or line like '%/%' or trim(line) like ''; -- like, not =: a second run meets a number column

alter table event_odds
    modify column line decimal(5, 2) comment 'hdc: home handicap, -0.75 = home gives 0.5/1; ou, corner: total';

update event_odds_timeline
set line = if(trim(line) = '', null, cast(
        if(left(trim(line), 1) = '-', -1, 1)
            * (substring_index(trim(leading '+' from trim(leading '-' from substring_index(trim(line), '#', 1))), '/', 1)
             + substring_index(trim(leading '+' from trim(leading '-' from substring_index(trim(line), '#', 1))), '/', -1)) / 2
        as decimal(5, 2)))
where line like '%#%' or line like '%/%' or trim(line) like ''; -- like, not =: a second run meets a number column

alter table event_odds_timeline
    modify column line decimal(5, 2) comment 'hdc: home handicap, -0.75 = home gives 0.5/1; ou, corner: total';

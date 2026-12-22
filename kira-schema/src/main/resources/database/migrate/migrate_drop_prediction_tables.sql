-- Drop the prediction tables: only match data is collected for now.
--
-- DESTROYS all stored predictions. Back up first if any of them matter:
--   mysqldump <schema> event_prediction_score event_prediction prediction_version > prediction_backup.sql
-- To bring predictions back: run migrate_prediction_base_data.sql and the later migrate_prediction_*.sql again.
-- Preconditions: target schema selected; kira-producer, kira-queue, kira-gateway and kira-schema stopped, because
-- their old versions still use these tables. Safe to run again.

-- children first: each table has a foreign key to the next one
drop table if exists event_prediction_score;
drop table if exists event_prediction;
drop table if exists prediction_version;

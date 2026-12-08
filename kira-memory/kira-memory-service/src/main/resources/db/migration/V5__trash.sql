-- deleted_at: when the item went to the trash (UTC). NULL = live. Trashed items are hidden everywhere except the
-- trash list, keep their stored objects, and are deleted for good 30 days later.
ALTER TABLE media ADD COLUMN deleted_at DATETIME(3) NULL, ADD INDEX ix_media_deleted (deleted_at);

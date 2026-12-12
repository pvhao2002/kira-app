-- A board message can carry several photos: their ids as a JSON array, in display order.
-- messages.image_id is kept (no longer written) so the old rows stay readable; it is copied over here.
ALTER TABLE messages ADD COLUMN image_ids TEXT;
UPDATE messages SET image_ids = json_array(image_id) WHERE image_id IS NOT NULL;

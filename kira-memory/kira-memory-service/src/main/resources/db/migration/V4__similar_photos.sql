-- dhash: 64-bit difference hash of the thumbnail. NULL = not computed yet, 0 = nothing to compare.
-- similar_group: label shared by look-alike photos (id of the photo whose fingerprint created the group, no FK).
ALTER TABLE media ADD COLUMN dhash BIGINT NULL, ADD COLUMN similar_group BIGINT NULL,
  ADD INDEX ix_media_similar (similar_group, taken_at, id);

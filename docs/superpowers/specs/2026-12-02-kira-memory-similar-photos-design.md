# kira-memory: fold similar photos

Approved 2026-12-02. Module: `kira-memory` (service + UI). Rules: `kira-memory/AGENTS.override.md`.

## Why
- The admin often presses the shutter twice, so the gallery shows near-identical photos side by side. Duplicates
  creep in too: a copy re-saved from Zalo/Messenger, a file uploaded twice.
- Wanted: the app finds look-alike photos, the gallery folds them into one tile that says how many there are, a click
  opens a popup listing them, and the admin can delete any of them permanently.
- Success: bursts and duplicates show as one tile; cleaning up is one click (plus confirm) per photo.
- Anti-goal: hiding a distinct memory behind an unrelated tile. A false merge is worse than a missed one, so matching
  is conservative, and the admin can undo a merge with "Không giống".

## Decided with the user
- Scope **B**: compare every photo in the library, not only consecutive shots.
- Display **fold in the main feed**: one tile per group at the newest member's place; older members are hidden from
  their own date until deleted. Plus an "Ảnh tương tự" chip in the album rail that lists every group in one place.
- Both accounts see the groups; only the admin deletes (permanent, after a confirm).
- A wrongly grouped photo is fixed with a **"Không giống"** button in the popup (admin): the photo leaves the group
  and shows on its own again.

## Approaches (picked: first)
- **Fingerprint on the server, stored group.** The service fingerprints the thumbnail it already receives, stores the
  fingerprint and a group label per photo, and folds groups in the feed query. It sees the whole library (B), works
  the same for both accounts, and a background job covers old photos. Cost: a migration, a job, a heavier feed query.
- Compare in the browser. It only sees the pages loaded so far (60 at a time), so duplicates across dates (B) are out
  of reach, and every visit recomputes.
- External vision/AI service. Better at "same scene, other angle", but it sends private photos to a third party and
  needs keys, which defeats the point of a private two-person site.

## Design
**Fingerprint**
- 64-bit dHash of the browser-made thumbnail (≤ 480 px JPEG, upright, kept for every item): a 9×8 grayscale
  area-average grid, bit = cell brighter than its right neighbour. JDK `javax.imageio` only (works headless in the
  prod image); no new dependency.
- Only `kind = IMAGE` rows with a known width. Uploads the browser cannot decode (HEIC in Chrome) get a drawn heart
  thumbnail and `width = null`; the UI has sent the width since the first commit. Videos never.
- Flat images (gray range of the 72 cells < ~10: pocket shots, blank sky) get `0` = nothing to compare. Their dHash is
  noise or zero and would match each other.
- Decode guard: read the header first and skip anything over 4096 px per side. Any decode error also gives `0`.
  Fingerprinting never fails an upload.

**Similar** (Hamming distance `BIT_COUNT(a ^ b)`; MySQL runs BIGINT bit ops as unsigned 64-bit, negative longs
included). Both photos must have the same aspect ratio (±2 %). Bursts share dimensions and re-saved copies keep the
ratio, while the 9×8 grid squashes every photo to one shape, so this rules out many chance matches. Then:
- ≤ 5 bits at any date (re-saved copies, double uploads), or
- ≤ 10 bits when taken within 2 minutes of each other (bursts; re-saved copies lose EXIF, so they rely on the first
  rule).
- Fixed constants in code, as starting values.
- My call: the 2-minute rule applies to every photo. Photos without EXIF (chat-app copies, screenshots) carry the
  file's save time, so a batch saved together sits within seconds. Telling them apart needs a new upload field, and
  old rows could not be classified; the aspect guard, the lower 10 and "Không giống" cover it.

**Groups**
- Migration V4: `media.dhash BIGINT NULL` (NULL = not fingerprinted yet, 0 = nothing to compare),
  `media.similar_group BIGINT NULL`, index `(similar_group, taken_at, id)`. Old code reads and writes named columns
  only, so a rollback to the previous image keeps working.
- When a photo gets a fingerprint, find the closest similar photo (smallest distance, then nearest in time):
  - none → no group;
  - that photo is in a group → join it;
  - otherwise → both get a new label: the id of the photo being fingerprinted.
- A photo is fingerprinted once, so a label never repeats, even after the photo it came from is deleted or split off
  (hence no FK).
- Groups never merge. A photo similar to two groups joins the closest, so one bridging shot cannot fuse two bursts.
- Assignment runs under one in-process lock: two uploads are stored at once, and the service is single-instance like
  `UploadSessions`. The fingerprint and the labels are written in one transaction, so a failed assignment leaves the
  photo un-fingerprinted for the job to retry.
- Each new photo scans every fingerprint. That is fine for tens of thousands of photos; add a `shortcut:` comment
  naming the upgrade (multi-index hashing).
- Deleting leaves the rest grouped, and a group with one photo left shows as a normal photo. If the deleted photo was
  the only link between two others, they stay grouped (accepted, `shortcut:` comment; "Không giống" fixes it).
- "Không giống" clears that photo's label and keeps its fingerprint, so the job never regroups it. A later upload that
  matches it may form a new group with it, but never puts it back in the old one: groups never merge and labels
  never repeat.

**Upload and backfill**
- `MediaService.store`: after the row is written, fingerprint the local thumbnail and assign the group. A failure is
  logged without content and the upload still succeeds.
- Scheduled job (the virtual-thread scheduler is already on): first run about 1 min after start, then every 10 min.
  - It takes photos with no fingerprint yet by id, upward from where the last round stopped and wrapping around. For
    each it reads the thumbnail from that photo's provider, fingerprints it and assigns its group. Rows that keep
    failing never block the rest.
  - Thumbnail missing or unreadable → `0`. Provider not configured → skipped.
  - Any other storage error → leave that photo for a later round; several errors in a row end the round
    (Hugging Face rate limits, outages).
  - With nothing left, a round is one cheap query.
- Reset after a threshold change (by hand, documented in `kira-memory/docs/deployment.md`): null `dhash` and
  `similar_group`. The job then fingerprints the whole library again, re-reading every thumbnail; "Không giống"
  splits are lost.

**API** (the service, `core/api.ts` and `docs/api.md` change together)
- `Media` gains:
  - `similarGroup`: the label, or null;
  - `similarCount`: members folded into this item in this list, 1 when alone. It is always 1 in single-item responses
    (edit, upload status, "Không giống"); the gallery keeps the list's value.
- `GET /api/media` folds by default, within the list asked for (all / `groupId` / `ungrouped`). A photo is listed only
  if no newer member of its group is in the same list, and `similarCount` counts that group's members in the list.
  The cursor format is unchanged.
- `similarGroup=K`, combined with the same list filter: that group's members in the list, unfolded, newest first, up
  to 100 (`shortcut:`). Each carries the same `similarCount`.
- `similar=true`: only items whose group has ≥ 2 members, library-wide (the chip).
- New `POST /api/admin/media/{id}/not-similar` (ADMIN): takes the photo out of its group and returns it; 404 when
  missing.
- Deleting stays `DELETE /api/admin/media/{id}` / `POST /api/admin/media/delete`. Fingerprints never leave the
  service, and `/m/...` URLs are untouched.

**UI**
- Tile with `similarCount > 1`: a pill "3 ảnh tương tự" top-left and a stacked-paper edge. Videos carry the ▶ badge
  there but are never grouped. A click opens the popup instead of the viewer.
- Popup: a new component with the upload dialog's frame (backdrop, focus trap, Esc, bottom sheet on phones).
  - Title with the count; members newest first.
  - Each member shown large: the original, with the thumbnail behind it while loading, lazy; plus date and time,
    width×height and caption.
  - Admin, per photo: "Xoá" with confirm "Xoá ảnh này? Ảnh sẽ bị xoá khỏi nơi lưu trữ và không khôi phục được.", and
    "Không giống" with no confirm (nothing is lost). Errors shown inline. The other account sees neither button.
- After a change to a folded tile (delete or "Không giống" in the popup, delete or move-out from the viewer), the
  gallery refetches that group in the current list and removes the tile.
  - The newest remaining member, and a photo split off with "Không giống", go back in at their places by date when
    those places are already loaded; otherwise a later page brings them.
  - The chip's list shows only groups with at least two left, and never a split-off photo.
  - The rest of the feed is not reloaded. Pages are de-duplicated by id when appended.
- Viewer arrows walk tiles only. An edit keeps the tile's `similarCount`, and the chip's list keeps edited tiles.
- Select mode: a folded tile selects or unselects all its members (fetched; the whole group in the chip's list), so
  move and delete act on the whole pile and the confirm counts photos.
- Chip "Ảnh tương tự" after "Chưa vào nhóm", for both accounts, with a heading and empty text to match.

## Tests
- Unit: a JPEG vs a re-encoded or slightly brightened copy ≤ 5; vs a different image > 12; a flat image → 0.
- IT (Testcontainers) needs real JPEG thumbnails with a width; the current upload helper sends fake bytes and no width,
  which keeps the old tests ungrouped. Cases:
  - two near-identical uploads → one item with count 2, both listed via `similarGroup`;
  - a different photo stays alone, and so does a portrait vs landscape pair;
  - the burst rule matches within 2 minutes but not a day apart;
  - the album filter folds per list;
  - deleting one member → a normal item;
  - "Không giống" → the photo lists on its own, the rest stay grouped; a near-identical upload of it then forms a
    group with a new label;
  - the job groups rows that had no fingerprint;
  - negative hashes match.
- UI (Vitest): the pure helpers (placing items by date with de-duplication, select expansion).

## Non-goals
Picking the best shot automatically, putting a split-off photo back into a group by hand, similarity for videos,
showing hidden members in the viewer, same-scene/AI similarity, multi-instance locking, regrouping when thresholds
change.

## Left to the builder
Code structure, exact Vietnamese copy, popup layout and pill/stack visuals, threshold tuning, the job's batch size,
and keeping the scheduled run out of the IT's way.

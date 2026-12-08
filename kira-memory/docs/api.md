# kira-memory API

All JSON. Auth is the `km_session` cookie set by login. Errors: `{status, code, message}` (message is Vietnamese).

## Public (no cookie)
| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/login` | `{username, password}` → `User`, sets cookie. 401 `BAD_CREDENTIALS`, 429 after 10 failures / 15 min |
| POST | `/api/auth/logout` | clears cookie |
| GET | `/api/public/login-banner` | `{since: "2018-06-14", imageUrl: string \| null}` |
| GET | `/m/{id}/{sig}/o.{ext}` | original bytes; Range supported; immutable cache headers |
| GET | `/m/{id}/{sig}/t.jpg` | JPEG thumbnail (≤ 480 px) |

## Both accounts
| Method | Path | Notes |
|---|---|---|
| GET | `/api/auth/me` | `User {id, username, role: ADMIN\|VIEWER, displayName}` |
| PUT | `/api/auth/password` | `{currentPassword, newPassword}` (new: 8–100 chars, ≤ 72 bytes) → `User` + a fresh cookie; every other session of the account gets 401. 400 `WRONG_PASSWORD` (counts toward the login limit), `SAME_PASSWORD`, `VALIDATION_ERROR`; 429 `TOO_MANY_ATTEMPTS` |
| GET | `/api/media?groupId=&ungrouped=true&similarGroup=&similar=true&cursor=&limit=60` | `{items: Media[], nextCursor}`; newest `takenAt` first; limit ≤ 100. Look-alike photos fold within the list asked for (all / `groupId` / `ungrouped`): only a group's newest member in that list is returned, its `similarCount` = the group's members in that list. `similarGroup` lists that group's members in the list, unfolded. `similar=true` keeps only groups of ≥ 2 members |
| GET | `/api/media/on-this-day` | `{items: Media[]}`: up to 12 photos taken on today's day and month (Vietnam time) in earlier years, newest year first; empty on most days |
| GET | `/api/groups` | `Group[] {id, name, pinned, count, coverUrl}`; pinned first (latest pin on top), then newest |
| GET | `/api/messages?before=&limit=50` | `Message[] {id, author, authorName, body, createdAt}`, newest first |
| POST | `/api/messages` | `{body}` (1–2000 chars) → `Message`; also pushed as SSE `message` |
| GET | `/api/events` | `text/event-stream`: `ready`, `message` (Message), `settings` ({widgetShape}); `:ping` every 25 s |
| GET | `/api/settings` | `{widgetShape}` |
| GET | `/api/cycle` | `{starts: string[]}`: Em's period start days (`YYYY-MM-DD`), newest first, the last 12 |
| POST | `/api/cycle` | `{day}` (14/06/2018 to today in Vietnam) → `{starts}`; logging a day again keeps one entry. 400 `INVALID_DAY` |
| DELETE | `/api/cycle/{day}` | → `{starts}`; removing a day that is not there is fine. 400 `INVALID_DAY` |

`Media = {id, kind: IMAGE|VIDEO, contentType, width, height, caption, groupId, takenAt, createdAt, provider, url, thumbUrl, similarGroup, similarCount, deletedAt}`
(`deletedAt`: when it went to the trash, null for live items; trashed items are left out of every list, count, cover and the login banner. `similarGroup`: look-alike group label or null; `similarCount`: members folded into this item in this list, 1 when alone, always 1 outside lists.)

## Admin only (`/api/admin/**`)
| Method | Path | Notes |
|---|---|---|
| PUT | `/api/admin/media/{id}` | `{caption, groupId}` (both replaced; null clears) |
| POST | `/api/admin/media/{id}/not-similar` | takes the photo out of its look-alike group → `Media`; it is never put back into that group automatically. 404 `NOT_FOUND` |
| POST | `/api/admin/media/move` | `{ids: number[], groupId: number \| null}` → `{moved}` |
| DELETE | `/api/admin/media/{id}` | moves it to the trash → 200, empty body; 404 `NOT_FOUND` if missing or already trashed |
| POST | `/api/admin/media/delete` | `{ids: number[]}` (1–200) → `{deleted}`: moves them to the trash; unknown or already trashed ids are skipped |
| POST | `/api/admin/media/restore` | `{ids: number[]}` (1–500) → `{restored}`: takes them out of the trash |
| GET | `/api/admin/trash` | `{items: Media[]}`: the newest 200 trashed items, most recently trashed first |
| POST | `/api/admin/trash/purge` | `{ids: number[]}` (1–200) → `{deleted}`: deletes trashed items for good (storage first, then the row, then the Cloudflare cache); live or unknown ids are skipped. The first storage error stops the batch (502 `STORAGE_FAILED`); items deleted before it stay deleted |
| PUT | `/api/admin/users/{username}/password` | `{newPassword}` (8–100) → 204; signs that account out on every device. 400 `USE_CHANGE_PASSWORD` for your own account, 404 `NOT_FOUND` |
| POST / PUT | `/api/admin/groups`, `/api/admin/groups/{id}` | `{name, pinned}` |
| DELETE | `/api/admin/groups/{id}` | media in it becomes ungrouped |
| POST | `/api/admin/uploads` | `{contentType, size}` (≤ 2 GB) → `UploadStatus`; 507 `SERVER_DISK_FULL` when the temp disk is short |
| PUT | `/api/admin/uploads/{id}/chunks/{index}` | raw `application/octet-stream`, exactly `chunkSize` bytes (last chunk: the rest); re-sending is safe |
| POST | `/api/admin/uploads/{id}/complete` | multipart: `thumb` (JPEG ≤ 2 MB), optional `caption`, `groupId`, `width`, `height`, `takenAt` → 202 `UploadStatus`; storing runs in the background |
| GET | `/api/admin/uploads/{id}` | `UploadStatus {uploadId, state: RECEIVING\|PROCESSING\|DONE\|FAILED, size, chunkSize, totalChunks, receivedChunks, missingChunks, media, error}` |
| GET / PUT | `/api/admin/settings` | `{widgetShape, storageProvider: HUGGING_FACE\|R2, bannerMediaId, huggingFaceConfigured, r2Configured}`; PUT takes any of `widgetShape`, `storageProvider`, `bannerMediaId`, `clearBanner` |

Trash: deleting only moves media to the trash. The service purges trashed items older than 30 days on its own (every 6 hours, in batches of 20).

Accepted types: jpeg/png/webp/gif/avif/heic/heif/mp4/mov/webm. Chunks exist because Cloudflare rejects request bodies over 100 MB.

Widget shapes: `heart, circle, star, flower, cloud, envelope, bubble`, or `auto` (the UI picks a different one every minute, the same on every device).

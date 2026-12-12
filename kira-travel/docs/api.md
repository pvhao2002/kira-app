# kira-travel API

JSON over `/api`, no auth. Errors: `{ "message": "<Vietnamese text>" }` with 400 / 404 / 426 / 500.

## Types
- `Trip`: `{ id, name, startDate, endDate, createdAt }` — dates `YYYY-MM-DD` or null.
- `Item`: `{ id, kind, day, time, title, note, link, cost, done, createdAt }` — `kind` ∈ `transport | stay | food |
  play | ticket | other`; `day` `YYYY-MM-DD`|null; `time` `HH:MM`|null; `cost` whole VND|null; `done` 0|1.
- `Message`: `{ id, author, text, link, imageIds, createdAt }` — `imageIds` is a list (0–10, in display order) of this
  trip's uploaded photos; at least one of text / link / a photo.

## Endpoints
| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/trips` | | `Trip[]` |
| POST | `/trips` | `{ name, startDate?, endDate? }` | 201 `Trip` |
| GET | `/trips/:id` | | `{ trip, items, messages }` (items by day, time) |
| PUT | `/trips/:id` | as POST | `Trip` |
| DELETE | `/trips/:id` | | 204 (cascades) |
| POST | `/trips/:id/items` | `{ kind, title, day?, time?, note?, link?, cost?, done? }` | 201 `Item` |
| PUT | `/trips/:id/items/:itemId` | full item | `Item` |
| DELETE | `/trips/:id/items/:itemId` | | 204 |
| POST | `/trips/:id/images` | raw bytes, `Content-Type: image/jpeg|png|webp|gif`, ≤ 1.5 MB | 201 `{ id }` |
| GET | `/images/:imageId` | | the image, cached immutable |
| POST | `/trips/:id/messages` | `{ author, text?, link?, imageIds? }` | 201 `Message` |
| DELETE | `/trips/:id/messages/:messageId` | | 204 (also deletes its photos) |
| GET | `/trips/:id/ws` | WebSocket upgrade | live events |

## Live events (WebSocket text frames)
`{ "type": "item" | "item-deleted" | "message" | "message-deleted" | "trip" | "trip-deleted", "data": … }` —
`item`/`message`/`trip` carry the full row, `*-deleted` carry `{ id }`. Clients may send `ping`; the server answers
`pong`.

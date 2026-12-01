# API

JSON under `/api/`, reached only through CloudFront. Errors are `{ "error": "<code>" }`; the codes are explained in `web/js/errors.js`. Statuses: 400 bad request or unknown thing, 401 not signed in or not allowed, 409 wrong state or a limit, 429 slow down. Never 403 or 404 (CloudFront turns those into the site's 404 page). Every request other than GET must be `content-type: application/json`.

A **collection** (of programmes) is called a `set` in the code, API addresses and stored data.

The admin session is the `swim_admin` cookie (HttpOnly, Secure, SameSite=Strict, 12 hours).

## Public (cached about 10 seconds)

| Route | Returns |
|---|---|
| `GET /api/public/site` | about text, whether suggestions and registration are open |
| `GET /api/public/clubs` | clubs, oldest first |
| `GET /api/public/clubs/:slug` | club |
| `GET /api/public/clubs/:slug/manifest` | the club's web app manifest (`application/manifest+json`) |
| `GET /api/public/clubs/:slug/next` | `state` (`upcoming`, `past`, `unscheduled`, `empty`), `next`, `current`; `next` has `earlier` and `later` (`{ date, id }` or null) |
| `GET /api/public/clubs/:slug/swims/:date/:programme` | one scheduled swim: `swim` (with `earlier`, `later`), `when` (`past`, `now`, `next`, `later`), `otherYear`; `no-swim` if not on the schedule, or random, or over 400 days away |
| `GET /api/public/clubs/:slug/archive` | collections, active first |
| `GET /api/public/clubs/:slug/sets/:set` | a collection and its programmes |
| `GET /api/public/clubs/:slug/suggestions` | suggested programmes, newest first |
| `POST /api/clubs/:slug/suggest` | `{ author, details, title?, distance? }` (not cached) |
| `POST /api/clubs/:slug/programmes/:programme/vote` | `{ vote: up\|down }`; returns `reviews` (not cached) |
| `POST /api/clubs/:slug/programmes/:programme/comments` | `{ name, comment }`; returns `reviews` (not cached) |

Each swim returned by `next` carries `reviews`: `{ up, down, comments: [{ name, comment, date }] }`. Only programmes of the active collection can be reviewed.

## Accounts

`POST /api/auth/register`, `login`, `logout`, `recover` (`{ username, code, next }`), `recovery-codes`, `password`, `delete`, `notices/dismiss`; `GET /api/auth/me`.

## Club admin

All under `/api/admin/`; `:club` must be yours (the site admin may use any, including `demo`).

| Route | Purpose |
|---|---|
| `GET clubs`, `POST clubs` | list mine; create `{ slug, name, timeZone }` |
| `GET\|PATCH\|DELETE clubs/:club` | overview (club, group, collections, next swim); edit; delete `{ confirm: slug }` |
| `PUT\|DELETE clubs/:club/logo` | `{ data: base64 }`; an app icon made from the old logo is removed |
| `PUT\|DELETE clubs/:club/icon` | `{ small, large, custom? }`: base64 PNGs of exactly 192 and 512 pixels square; `custom` keeps it when the logo changes |
| `POST clubs/:club/sets` | `{ name, details? }` |
| `GET\|PATCH\|DELETE clubs/:club/sets/:set` | `:set` may be `-` (no collection) for GET; delete takes `{ keepProgrammes }` |
| `POST clubs/:club/sets/:set/programmes` | new programme |
| `PUT\|DELETE clubs/:club/sets/:set/programmes/:programme` | PUT replaces it; `setId` moves it |
| `PUT clubs/:club/active` | `{ setId }` |
| `PUT clubs/:club/schedule`, `POST clubs/:club/schedule/reroll` | `{ mode: day\|exact\|random, weekdays? }` (`weekdays`: swim days for `day`, 1 Monday to 7 Sunday; omitted keeps them); pick another |
| `POST clubs/:club/clone-set` | `{ fromClubId, setId, name? }` |
| `POST clubs/:club/clone-programme` | `{ fromClubId, fromSetId, programmeId, toSetId }` |
| `GET clubs/:club/reviews/:programme` | a programme's reviews, with comment ids |
| `DELETE clubs/:club/reviews/:programme/:review` | remove a written review; returns the rest |
| `GET directory`, `GET search?q=` | clubs (`managed`: yours to manage); collections and programmes of every public club |

## Site admin

All under `/api/site/`: `GET users`, `PATCH|DELETE users/:name` (`status`, `maxClubs`; delete takes `{ confirm: name }`), `POST users/:name/reset-password`, `GET clubs`, `PATCH clubs/:club` (`status`: `active` or `hidden`; `owner`), `GET|PUT settings` (`registrationOpen`, `suggestionsOpen`, `about`).

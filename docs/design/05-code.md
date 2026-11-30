# 5. Code (C4 level 4)

The few abstractions that the rest of the code hangs from.

## Composition: one application, three hosts

```mermaid
classDiagram
  class createApp {
    +createApp(store, assets, now, originSecret) handle
    handle(request) response
    handle.routes
    handle.repo
  }
  class Store {
    <<interface>>
    get(pk, sk)
    put(pk, sk, data, options) bool
    delete(pk, sk)
    query(pk, prefix, options)
    queryIndex(indexPk)
    increment(pk, sk, ttl) number
  }
  class Assets {
    <<interface>>
    put(key, bytes, type)
    delete(key)
    deletePrefix(prefix)
  }
  class Repo {
    createRepo(store, now)
    users, sessions, rates
    clubs, groups
    sets, programmes, reviews
  }
  Store <|.. DynamoStore
  Store <|.. MemoryStore
  Assets <|.. S3Assets
  Assets <|.. MemoryAssets
  createApp --> Repo
  Repo --> Store
  createApp --> Assets
  Lambda ..> createApp : Dynamo + S3
  DevServer ..> createApp : memory
  Tests ..> createApp : memory, controlled clock
```

Because the store, the files and the clock are passed in, every rule can be tested without AWS. `tests/store/contract.js` is run against both stores, so they cannot drift apart.

A request, inside the application, is `{ method, path, query, headers, body, ip }`; a response is `{ status, headers, cookies, body }`.

## Adding to the router

```js
router.get('/api/admin/clubs/:club/example', club(async (req, c, user) => json(200, { ok: true })));
```

`req.params.club` is already checked; `c` is the club; `fail(400, 'code')` ends the request.

## Scheduling (`api/lib/schedule.js`)

Pure functions. "Now" is `{ date: 'yyyy-mm-dd', time: 'hh:mm' }` in the club's time zone.

| Function | Answers |
|---|---|
| `compareProgrammes`, `compareSets` | listing order |
| `onDate` (internal) | which programmes are swum on a date |
| `nextSwim(programmes, schedule, now, seed)` | `{ state, next, current }` |
| `neighbours(programmes, schedule, date, id)` | the swims either side, for « » |
| `randomPick(programmes, date, schedule, seed)` | the random schedule's choice for a day |
| `reroll(...)` | the admin's "Random" button |

`schedule` is `{ mode, weekdays?, override? }`:

| Mode | A programme is on a date when |
|---|---|
| `day` | the weekday is a swim day (1 Monday … 7 Sunday; all if not stated) and `day` equals the day of month or is `*` |
| `exact` | `day`, `month` and `year` each equal the date's or are `*` |
| `random` | it has the highest SHA-256 of `seed \| date \| programme id` (or is the admin's `override` for that date) |

```mermaid
flowchart TD
  start([nextSwim]) --> empty{any programmes?}
  empty -- no --> e["state: empty"]
  empty -- yes --> running["current = a swim today that has<br/>started and not ended"]
  running --> ahead{"first swim starting after now,<br/>looking up to 8 years ahead"}
  ahead -- found --> up["state: upcoming"]
  ahead -- none --> back{"latest swim in the past?"}
  back -- found --> past["state: past"]
  back -- none --> un["state: unscheduled<br/>(no date can ever match,<br/>e.g. only days above 31)"]
```

Points that surprise people:

- Random picks use "highest hash wins", so adding a programme rarely changes a day's pick. Nothing is stored for a day, which is why random has no « » arrows.
- Earlier swims are *recalculated* from the current collection and schedule. There is no history.
- Days 32 to 99 never match a date.

## Validation (`api/lib/validate.js`)

Each function returns a **clean copy** containing only known fields, or throws an error code: `programmeFields`, `setFields`, `clubFields`, `weekdayList`, `reviewFields`, `logoImage` (type decided from the file's first bytes). All limits are in `LIMITS`. Routes never store a request body directly.

## Accounts (`api/lib/passwords.js`, `context.js`)

| Thing | How |
|---|---|
| Password | scrypt with a random salt |
| Session | random token in an HttpOnly, Secure, SameSite=Strict cookie (path `/api`); only its SHA-256 is stored; 12 hours |
| Session validity | the account exists, is active, and its `sessionGen` and `uid` match the session's |
| Ending all sessions | increase `sessionGen` (password change, reset, recovery) |
| Reused usernames | a new account gets a new `uid`, so old sessions never carry over |
| Recovery | 8 one-time codes, stored as hashes bound to the username |

## Formatting text

Stored exactly as typed. Rendered in the browser by `markdown.js`: `- ` bullets, `**bold**`, `*italic*` / `_italic_`, `__underline__`, line breaks; links only where requested (descriptions, About).

## Front-end idiom

```js
fill(el('h1', {}, title), ...items.map(card));            // build and replace the page body
const res = await getJson(url);                           // { ok, status, body }; never throws
if (!res.ok) fill(message(explain(res), 'error'));
```

Admin forms use `form(testId, fields, label, send, done)` from `admin-shell.js`, which disables the button, shows errors and calls `done` on success.

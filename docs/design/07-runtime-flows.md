# 7. Runtime flows

## A swimmer opens "Next"

```mermaid
sequenceDiagram
  actor S as Swimmer
  participant B as Browser
  participant C as CloudFront
  participant S3 as S3 site
  participant A as API (Lambda)
  participant D as DynamoDB

  S->>B: /my-club/next/
  B->>C: GET page
  Note over C: rewrite.js serves /_club/next/index.html
  C->>S3: fetch if not cached
  C-->>B: page + security headers
  B->>C: GET scripts and styles
  B->>C: GET /api/public/clubs/my-club/next
  alt cached within about 10 s
    C-->>B: cached answer
  else
    C->>A: forwarded with x-origin-verify
    A->>D: address, club, group
    A->>D: active collection's programmes
    A->>A: nextSwim() in club time
    A->>D: reviews of the swims shown
    A-->>C: JSON, s-maxage=10
    C-->>B: JSON
  end
  B->>B: draw heading, arrows, programme, reviews
```

`«` and `»` are ordinary links (`?on=<date>&swim=<id>`) which the same page answers from `/api/public/clubs/<club>/swims/<date>/<id>`. If that swim is not on the schedule, the page replaces itself with the plain next page.

## Signing in, then saving a change

```mermaid
sequenceDiagram
  actor U as Club admin
  participant B as Browser
  participant A as API
  participant D as DynamoDB

  U->>B: username, password
  B->>A: POST /api/auth/login
  A->>D: failures so far? user
  A->>A: scrypt compare (also for unknown names)
  A->>D: store session hash (12 h)
  A-->>B: Set-Cookie swim_admin (HttpOnly, Strict)
  B->>B: remember "signed in" on this device

  U->>B: edit a programme, Save
  B->>A: PUT /api/admin/clubs/ID/sets/ID/programmes/ID (JSON + cookie)
  A->>A: content type must be JSON
  A->>D: session, user
  A->>D: club (owner or site admin?)
  A->>D: count this write
  A->>A: programmeFields() cleans the input
  A->>D: write programme, touch collection
  A-->>B: saved programme
```

Swimmers see the change within about ten seconds (the public cache).

## Registering and creating a club

```mermaid
sequenceDiagram
  actor U as New admin
  participant A as API
  participant D as DynamoDB

  U->>A: register
  A->>D: registration open? rate limits
  A->>D: create user only if the name is free
  A-->>U: session + 8 recovery codes (shown once)
  U->>A: create club (name, address, time zone)
  A->>D: claim address only if free
  A->>D: write club
  A->>D: copy demo collection and its schedule
  A->>D: create empty Suggestions
  A-->>U: club
```

## A suggestion or a review (no account)

```mermaid
flowchart LR
  post(["POST from a public page"]) --> visible{"club visible?<br/>suggestions open?"}
  visible -- no --> no[refused]
  visible -- yes --> bot{"hidden field<br/>filled in?"}
  bot -- yes --> pretend["pretend success,<br/>store nothing"]
  bot -- no --> clean{"valid? (reviews: no links,<br/>no rude words)"}
  clean -- no --> no
  clean -- yes --> rate{"within limits?"}
  rate -- no --> slow[429]
  rate -- yes --> store["store"]
```

A suggestion becomes a programme in the Suggestions collection, with the next free day number and the active collection's times: a swimmer cannot choose when it is swum. Reviews can only be added to programmes of the active collection.

Thumbs have no comment filter. One vote per browser per swim is a courtesy kept in `localStorage`; the server relies on its rate limits.

## Uploading a logo

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant S as S3 logos
  participant D as DynamoDB

  B->>B: resize to at most 512 px (image-shrink.js)
  B->>A: PUT /api/admin/clubs/ID/logo (base64)
  A->>A: PNG, JPEG or WebP by its first bytes, at most 300 KB
  A->>S: put assets/ID/random-name
  A->>D: point the club at it
  A->>S: delete the old picture
  A-->>B: /assets/ID/random-name
```

A new name each time means the long cache on `/assets/*` can never show an old picture.

Unless the club has chosen its own app icon, the browser then draws the 192 and 512 pixel icons from the same picture (`app-icon.js`) and sends them with `PUT /api/admin/clubs/ID/icon`. If that second step fails, the club simply has no icon of its own until one is made on the same tab.

## Export

Done entirely in the browser: `export.js` reads the club overview and then each collection through the ordinary admin routes, assembles the file, and saves it. There is no export route and no import.

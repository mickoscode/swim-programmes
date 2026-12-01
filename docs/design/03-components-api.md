# 3. API components (C4 level 3)

One Lambda function. No web framework: about a dozen small modules. Dependencies point downwards, and nothing below `lambda.js` knows about AWS except the two adapters.

```mermaid
flowchart TB
  gateway["API Gateway"]:::external

  subgraph lambda["API container (Lambda)"]
    direction TB
    entry["<b>lambda.js</b><br/>AWS adapter: event to request"]:::component
    app["<b>app.js</b> + <b>http.js</b><br/>origin secret, routing, JSON,<br/>CSRF guard, error mapping"]:::component

    subgraph routes["Routes"]
      auth["<b>routes-auth.js</b><br/>accounts, sessions,<br/>recovery codes"]:::component
      public["<b>routes-public.js</b><br/>public reads, suggestions,<br/>votes, comments"]:::component
      admin["<b>routes-admin.js</b><br/>clubs, collections, programmes,<br/>schedule, clone, search"]:::component
      site["<b>routes-site.js</b><br/>site admin"]:::component
    end

    context["<b>context.js</b><br/>who is asking, which club,<br/>rate limits"]:::component
    repo["<b>repo.js</b><br/>all data access and<br/>cascading changes"]:::component

    subgraph lib["lib/ : pure rules"]
      schedule["schedule.js<br/>time.js"]:::component
      validate["validate.js<br/>rude.js, slug.js"]:::component
      passwords["passwords.js"]:::component
    end

    subgraph adapters["Adapters"]
      dynamo["store/dynamo.js"]:::component
      memory["store/memory.js<br/>(tests, local)"]:::component
      assets["assets.js<br/>S3 or memory"]:::component
    end
  end

  table[("DynamoDB")]:::store
  bucket[("S3 logos")]:::store

  gateway --> entry --> app
  app --> routes
  routes --> context
  routes --> lib
  context --> repo
  routes --> repo
  repo --> dynamo
  repo -.-> memory
  admin --> assets
  dynamo --> table
  assets --> bucket

  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#fff
  classDef store fill:#2e7cc9,stroke:#0b4884,color:#fff
  style lambda fill:none,stroke:#666,stroke-dasharray: 6 4
```

## Responsibilities

| Module | Owns | Must not |
|---|---|---|
| `lambda.js` | Converting the API Gateway event, building the real store and assets once per container | Contain logic |
| `app.js` | The origin secret check, route matching, requiring JSON on every non-GET, size limit, turning thrown errors into responses | Know any route's meaning |
| `http.js` | Router, `json()` (cache and security headers), `cookie()`, `fail()` | |
| `context.js` | `currentUser`, `requireUser`, `requireSiteAdmin`, `loadManagedClub`, `loadPublicClub`, `clientKey`, `limit` | Be bypassed by a route |
| `routes-*.js` | Input to output for each address | Touch the store directly |
| `repo.js` | Key layout, creating and cascading deletes, limits that need a count | Know about HTTP requests |
| `lib/*` | Deterministic rules: scheduling, validation, filtering, hashing | Do any input or output |
| `store/*` | Seven primitive operations on a key-value table | Know what is stored |
| `assets.js` | Put and delete picture files | |

## Who may call what

```mermaid
flowchart LR
  request([Request]) --> secret{origin secret<br/>correct?}
  secret -- no --> reject[400]
  secret -- yes --> prefix{address}
  prefix -- "/api/public/*<br/>/api/clubs/*" --> pub["loadPublicClub<br/>(hidden and demo clubs do not exist)"]
  prefix -- "/api/auth/*" --> acc["account rules<br/>+ rate limits"]
  prefix -- "/api/admin/*" --> user["requireUser"]
  user --> club{"about one club?"}
  club -- yes --> managed["loadManagedClub<br/>owner or site admin"]
  club -- no --> ok[handler]
  managed --> ok
  prefix -- "/api/site/*" --> sa["requireSiteAdmin"]
```

- Every `/api/admin/clubs/:club…` route is wrapped by the `club()` helper in `routes-admin.js`, which signs in, checks ownership and rate-limits writes. Use it for any new club route.
- "Not yours" and "does not exist" give the same answer (`no-club`).
- `tests/api/security.test.js` lists the router's routes and tries each one anonymously and as the wrong admin, so a new route is covered without editing the test.

## Statuses and errors

`{ "error": "<code>" }` with 400 (bad or unknown), 401 (not signed in or not allowed), 409 (wrong state or a limit), 429 (rate), 500 (bug, logged). Never 403 or 404. Codes are turned into sentences by `web/js/errors.js`.

## Rate limits

Counters live in the table and expire. Visitor addresses are only stored as a short hash.

| What | Limit |
|---|---|
| Register | 4 per hour per address; 30 per hour in total |
| Failed sign-ins | 8 per 15 min per account and address; 60 per hour per account |
| Recovery | 15 per hour per address; 40 per account |
| Password change or confirmation | 10 per 15 min |
| Admin writes | 1000 per hour (site admin 5000) |
| Create club / upload logo / upload app icon | 5 / 20 / 40 per hour |
| Clone collection / programme | 40 / 200 per hour, sharing one counter |
| Search | 60 per 10 min |
| Suggestions | 5 per hour per address; 30 per day per club |
| Votes | 15 per day per address per programme; 60 per hour per address; 500 per day per club |
| Comments | 8 per hour per address; 60 per day per club |

API Gateway also caps the whole API (`api_throttle_rate_limit`, `api_throttle_burst_limit`).

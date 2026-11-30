# 2. Containers (C4 level 2)

A "container" in C4 is something that runs or stores data separately; it has nothing to do with Docker.

```mermaid
flowchart TB
  user(["<b>Swimmer or admin</b>"]):::person

  subgraph system["Swim Programmes"]
    direction TB
    web["<b>Web application</b><br/>[HTML, CSS, ES modules]<br/>Runs in the browser"]:::system
    cdn["<b>CDN and router</b><br/>[CloudFront + 2 CloudFront Functions]<br/>One address for everything:<br/>routing, caching, security headers"]:::system
    site[("<b>Site files</b><br/>[S3 bucket, private]<br/>The built web application")]:::store
    assets[("<b>Club logos</b><br/>[S3 bucket, private]")]:::store
    gateway["<b>API front door</b><br/>[API Gateway HTTP API]<br/>Throttling"]:::system
    api["<b>API</b><br/>[AWS Lambda, Node.js]<br/>All rules and all writes"]:::system
    table[("<b>Data</b><br/>[DynamoDB, one table]<br/>Accounts, clubs, programmes,<br/>reviews, sessions, rate limits")]:::store
    logs["<b>Logs</b><br/>[CloudWatch Logs]"]:::system
  end

  user -- "uses" --> web
  web -- "HTTPS: pages, /api/*, /assets/*" --> cdn
  cdn -- "pages and scripts<br/>(signed requests, OAC)" --> site
  cdn -- "/assets/*<br/>(signed requests, OAC)" --> assets
  cdn -- "/api/*<br/>adds secret header" --> gateway
  gateway -- "invokes" --> api
  api -- "reads and writes" --> table
  api -- "stores and deletes logos" --> assets
  api -- "errors" --> logs

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef store fill:#2e7cc9,stroke:#0b4884,color:#fff
  style system fill:none,stroke:#666,stroke-dasharray: 6 4
```

## The containers

| Container | Technology | Source | Responsibility |
|---|---|---|---|
| Web application | Static files, no framework, no runtime dependencies | [`web/`](../../web) | All screens. Asks the API for data; never holds authority |
| CDN and router | CloudFront; `rewrite.js`, `headers.js` | [`terraform/site.tf`](../../terraform/site.tf) | Single origin for the browser; friendly addresses; caching; headers |
| Site files | S3 | [`terraform/site.tf`](../../terraform/site.tf) | Holds `dist/`, replaced on each deploy |
| Club logos | S3 | [`terraform/assets.tf`](../../terraform/assets.tf) | Uploaded pictures under `assets/<club id>/` |
| API front door | API Gateway HTTP API | [`terraform/api.tf`](../../terraform/api.tf) | One route `ANY /api/{proxy+}`; request rate ceiling |
| API | Lambda, Node.js, arm64 | [`api/`](../../api) | Authentication, authorisation, validation, scheduling, storage |
| Data | DynamoDB | [`terraform/dynamodb.tf`](../../terraform/dynamodb.tf) | Everything that must be remembered |

## How CloudFront routes a request

The first matching behaviour wins.

| Path | Goes to | Methods | Cached | Functions |
|---|---|---|---|---|
| `/assets/*` | logos bucket | GET, HEAD | yes (files never change) | headers |
| `/api/public/*` | API | GET, HEAD | about 10 s, as the API's `Cache-Control` says; no cookies | headers |
| `/api/*` | API | all | never; cookies and viewer address forwarded | headers |
| everything else | site bucket | GET, HEAD, OPTIONS | yes, revalidated (files are uploaded with `no-cache`) | rewrite (request), headers (response) |

Consequences worth remembering:

- **The cache key ignores query strings.** Anything under `/api/public/` that varies must vary in the **path** (which is why one swim is `/swims/:date/:programme`). Pages may use query strings freely, because the page file is the same and its script reads them.
- **A 403 from any origin becomes the 404 page.** S3 answers 403 for a missing file; for this reason the API never uses 403 or 404.

## Friendly addresses

`terraform/rewrite.js` turns club addresses into the shared club pages:

| Address | File served |
|---|---|
| `/<club>/` | `/_club/index.html` |
| `/<club>/next/`, `archive/`, `suggest/` | `/_club/<page>/index.html` |
| `/admin`, `/help`, `/<club>` (no slash) | redirect, adding `/` |
| any folder | its `index.html` |

The reserved first segments (`admin`, `help`, `about`, `api`, `assets`, `css`, `js`, `img`) appear both there and in `api/lib/slug.js`; a test keeps them equal.

## Running it locally

`npm run dev` replaces the AWS containers with one Node server ([`scripts/dev-server.js`](../../scripts/dev-server.js)): it runs the same API with an in-memory store, serves `dist/`, and executes the **very same** CloudFront Function files. It does not imitate CloudFront's caching.

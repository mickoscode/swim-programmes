# swim-programmes

Build and share swim programmes for your club. Club admins create a club, build collections of programmes and choose how each day's swim is picked; swimmers see the next swim, browse the archive and suggest their own. A small, low-cost website on AWS (S3, CloudFront, API Gateway, Lambda, DynamoDB), deployed from this repository with Terraform and GitHub Actions.

**Run your own copy:** follow [docs/setup.md](docs/setup.md). You edit one file, [`site.config.json`](site.config.json), and run two commands.

## Layout

| Path | What it is |
|---|---|
| `site.config.json` | Every setting of a deployment |
| `web/` | The static site (plain HTML, CSS and ES modules; no framework, no third-party scripts) |
| `api/` | The API (Node, one Lambda): `app.js`, `routes-*.js`, `repo.js` (data), `lib/` (pure rules), `store/` (in memory and DynamoDB) |
| `terraform/` | The app's infrastructure, applied by CI after approval |
| `terraform/bootstrap/` | State bucket, CI roles and this repository's GitHub settings, applied from an admin computer |
| `scripts/` | Build, bootstrap, local server, site admin, demo collection, archive import, live site check |
| `tests/` | `unit/`, `api/` (in-memory store, controlled clock), `store/` (DynamoDB Local), `browser/` (Chromium) |
| `docs/` | [**Design**](docs/design/README.md) (how it all works), [setup](docs/setup.md), [requirements](docs/requirements.md), [API](docs/api.md), [import](docs/import.md), [security](docs/security.md) |

## Develop

```sh
npm ci
npm test                  # build, unit and API tests
npx playwright install chromium && npm run test:browser
npm run dev               # http://localhost:8787, in-memory data; siteadmin / dev-password-123
```

The store tests need DynamoDB Local:

```sh
docker run -d -p 8000:8000 amazon/dynamodb-local
DYNAMODB_ENDPOINT=http://localhost:8000 npm run test:store
```

## Pipeline

`main` is protected: every change is a pull request that must pass the checks, and merges are squashed.

| Workflow | When | What |
|---|---|---|
| Web checks | pull request | build and tests, store contract on DynamoDB Local, browser tests |
| Terraform PR checks | pull request touching Terraform | format, validate, TFLint, Trivy, read-only plan posted on the PR |
| Terraform apply | merge touching Terraform | plan, **approval**, apply, then a deploy |
| Deploy site | merge touching the site or API | tests, publish Lambda and S3, invalidate CloudFront, check the live site |
| CodeQL | pull request, merge, weekly | code scanning; on public repositories an error, or a security alert of medium severity or higher, blocks the merge |

No keys or secrets are stored in GitHub: workflows assume AWS roles through GitHub's OpenID Connect.

## Licence

[MIT](LICENSE). The licence covers the code in this repository, not the clubs' content on any deployed site.

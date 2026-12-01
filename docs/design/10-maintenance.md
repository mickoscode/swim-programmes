# 10. Maintaining it

## Start here

```sh
npm ci
npm test                  # build, unit and API tests (seconds)
npx playwright install chromium && npm run test:browser
npm run dev               # http://localhost:8787   siteadmin / dev-password-123
```

## Repository map

```text
site.config.json        every deployment setting
web/                    browser application (one entry script per page)
api/                    Lambda: app, routes, repo, lib (pure rules), store (adapters)
terraform/              application infrastructure; rewrite.js and headers.js run in CloudFront
terraform/bootstrap/    state, CI roles, GitHub settings
.github/workflows/      checks, apply, deploy
scripts/                build, bootstrap, dev server, admin and data scripts
tests/unit/             rules, CloudFront functions, page hygiene
tests/api/              the whole API with an in-memory store and a controlled clock
tests/store/            the store contract on DynamoDB Local
tests/browser/          real pages in Chromium under the real security headers
docs/                   requirements, API, setup, security, import, design
```

## Common changes

| To | Change |
|---|---|
| Add a field to a programme | `programmeFields` in `lib/validate.js`; `addProgramme` in `repo.js` (it copies named fields); `publicProgramme` in `routes-public.js`; editor in `admin-tab-sets.js`; `programme-view.js`; `export.js`, `plain-text.js`; the demo data and importer if relevant |
| Add an API route | the matching `routes-*.js`; for club routes wrap with `club()`; error sentence in `errors.js`; `docs/api.md`; a test |
| Add a page | HTML in `web/`, one entry script; reserve a new top-level folder in `lib/slug.js` **and** `terraform/rewrite.js` (needs a Terraform apply) |
| Add a club sub-page | the pattern in `rewrite.js`, the menu in `layout.js` |
| Add a schedule mode | `lib/schedule.js`, `SCHEDULE_MODES`, the schedule tab, help and requirements |
| Support several groups per club | data already carries `groupId`; add group records and pickers, and replace uses of `GROUP_ID` |
| Change a limit | `LIMITS` in `lib/validate.js` or the `limit()` call |
| Load another origin (font, script) | don't; if unavoidable, `terraform/csp.txt` and its tests |
| Use a new AWS service | permissions and boundary in `bootstrap/iam.tf` (owner runs bootstrap), then `terraform/` |
| Rename the site | `site.config.json` |

## Where a test belongs

| Proving | Put it in |
|---|---|
| A date or text rule | `tests/unit/` |
| What a route allows, stores or returns | `tests/api/` (use `setup()` from `helpers.js`; move time with `t.clock.ms`) |
| A store primitive | `tests/store/contract.js` |
| What a person sees or clicks | `tests/browser/` (use `t.fits` for phone layout, `t.clean` for console errors) |

## Traps

- **"set" or "collection"?** People read *collection*; code, addresses and stored data say `set`. A unit test fails if "set" appears on a page in that sense.
- **Public answers are cached by path only.** Never add a query parameter or anything personal under `/api/public/`.
- **Never answer 403 or 404** from the API.
- **CloudFront Functions** are a restricted JavaScript (`var`, no modern library) and limited to 10 KB. The tests execute the real files.
- **Lambda code is not deployed by Terraform.** Changing `api/` needs no apply.
- **Small table capacity.** A bulk job may be throttled for a moment; the SDK retries. Avoid designs that read everything on each page view.
- **Existing data has no migrations.** New fields need sensible defaults when absent (see `weekdays` and `uid`).
- **The repository is public.** Club data and personal notes stay in the ignored paths listed in `.gitignore`.

## Operating tasks

| Task | How |
|---|---|
| Reset the site admin password | `node scripts/create-site-admin.js` |
| Recreate a missing demo collection | `node scripts/seed-demo-set.js` |
| Load a text archive into a club | [`import.md`](../import.md) |
| Check the live site | `node scripts/check-site.js <url>` |
| See API errors | CloudWatch log group `/aws/lambda/<app>-api` |
| Redraw the logo and default app icons | `node scripts/make-logo.js "$PWD"` |

The scripts that touch live data need AWS credentials for the account.

## Known gaps

No import of exported files; no history of past swims; no alarms or budget alert; multi-record changes are not transactional; a known username can be locked out for an hour by repeated wrong guesses from several addresses; the rude-word filter is basic; Safari clipboard behaviour is not covered by tests; the installed app has no offline copy and has not been tried on an iPhone.

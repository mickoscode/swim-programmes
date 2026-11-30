# 9. Delivery pipeline

## Once: bootstrap

```mermaid
flowchart LR
  owner(["Owner"]):::person --> cfg["edit site.config.json"]
  cfg --> bs["scripts/bootstrap.sh<br/>AWS admin + GitHub admin token"]
  bs --> aws["state bucket, CI roles,<br/>boundary"]
  bs --> gh["repository settings, rulesets,<br/>environment, Actions variables"]
  gh --> run["run the Terraform apply workflow<br/>and approve it"]
  run --> dep["deploy workflow publishes"]
  dep --> adm["scripts/create-site-admin.js<br/>site admin + demo collection"]

  classDef person fill:#08427b,stroke:#052e56,color:#fff
```

The workflows learn about the account only from Actions variables that the bootstrap writes: `APP_NAME`, `AWS_REGION`, `AWS_ACCOUNT_ID`, `AWS_PLAN_ROLE_ARN`, `AWS_APPLY_ROLE_ARN`, `TF_STATE_BUCKET`, `OIDC_SUBJECT_PREFIX`. There are no secrets.

## Every change

```mermaid
flowchart TD
  branch["branch"] --> pr["pull request"]
  pr --> web["Web checks<br/>Validate site, Store tests, Browser tests"]
  pr --> tf["Terraform PR checks<br/>(skipped unless Terraform or config changed)<br/>validate, TFLint, Trivy, plan comment"]
  pr --> ql["CodeQL"]
  web --> gate{"ruleset on main:<br/>checks pass, no serious<br/>CodeQL alert, threads resolved"}
  tf --> gate
  ql --> gate
  gate --> merge["squash merge"]
  merge --> what{"what changed?"}
  what -- "web, api, scripts,<br/>package or config" --> deploy
  what -- "terraform or config" --> plan["Terraform plan"]
  plan --> changes{"changes?"}
  changes -- no --> done([nothing to apply])
  changes -- yes --> approve{"owner approves<br/>terraform-production"}
  approve -- yes --> applyjob["Terraform apply"] --> deploy
  approve -- no --> stop([nothing happens])

  deploy["Deploy site"]
```

## Deploy site

1. Install, build and run the unit and API tests.
2. Package `api/` into a zip.
3. Assume `<app>-deploy`; find the distribution by its comment.
4. Update the Lambda code and wait (the API goes first, so pages never call a missing route).
5. Sync `dist/` to the site bucket with `no-cache`, deleting removed files.
6. Invalidate CloudFront.
7. `scripts/check-site.js` checks the live site: pages, headers, anonymous access refused.

A failed check does not roll back: fix forward, or revert the pull request, which deploys again.

## Workflows

| File | Runs on | AWS role |
|---|---|---|
| `web-pr.yml` | pull request | none |
| `terraform-pr.yml` | pull request | plan (not for forks or Dependabot) |
| `terraform-apply.yml` | `main` changing `terraform/` or `site.config.json`; manual | plan, then apply |
| `deploy.yml` | `main` changing the site or API; manual; after an apply | deploy |
| `codeql.yml` | pull request, `main`, weekly | none |

## Rules to keep

- Required check names in `bootstrap/github.tf` must match job names; a job that does not apply must report "skipped", not be absent.
- Third-party actions are pinned to a commit and listed in `patterns_allowed`.
- Only the owner approves applies and runs the bootstrap (see [setup](../setup.md#who-can-approve)).
- App and website changes deploy on merge without a separate approval.
- Release tags (`v*`) cannot be moved or deleted.
- Dependabot proposes updates weekly.

# 8. AWS infrastructure

Two Terraform configurations, deliberately separate.

| Directory | Creates | Applied by |
|---|---|---|
| [`terraform/bootstrap/`](../../terraform/bootstrap) | state bucket, CI roles, permissions boundary, GitHub settings | the owner, from their computer (`scripts/bootstrap.sh`) |
| [`terraform/`](../../terraform) | the application | GitHub Actions, after approval |

## Deployment view

```mermaid
flowchart TB
  internet(["Browsers"]):::person
  gha["GitHub Actions"]:::external

  subgraph account["AWS account"]
    subgraph global["Global"]
      cf["CloudFront distribution<br/>comment: &lt;app&gt;"]:::aws
      fn1["Function &lt;app&gt;-rewrite"]:::aws
      fn2["Function &lt;app&gt;-headers"]:::aws
      oac["Origin access control"]:::aws
      oidc["GitHub OIDC provider"]:::boot
      iam["IAM roles and boundary"]:::boot
    end
    subgraph region["Region (aws_region)"]
      siteb[("S3 &lt;app&gt;-&lt;account&gt;")]:::store
      assetb[("S3 &lt;app&gt;-assets-&lt;account&gt;")]:::store
      apigw["API Gateway &lt;app&gt;-api"]:::aws
      lambda["Lambda &lt;app&gt;-api"]:::aws
      ddb[("DynamoDB &lt;app&gt;-main")]:::store
      logs["Log group /aws/lambda/&lt;app&gt;-api"]:::aws
      state[("S3 tfstate-&lt;app&gt;-&lt;account&gt;")]:::boot
    end
  end

  internet --> cf
  cf --- fn1
  cf --- fn2
  cf -- "signed by" --- oac
  cf --> siteb
  cf --> assetb
  cf --> apigw --> lambda
  lambda --> ddb
  lambda --> assetb
  lambda --> logs
  gha -- "assumes a role" --> oidc
  oidc --> iam
  gha -- "state" --> state

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#fff
  classDef aws fill:#1168bd,stroke:#0b4884,color:#fff
  classDef store fill:#2e7cc9,stroke:#0b4884,color:#fff
  classDef boot fill:#5b4a9e,stroke:#3d3170,color:#fff
```

Purple resources belong to the bootstrap.

## Application resources

| Resource | File | Notes |
|---|---|---|
| S3 site bucket | `site.tf` | private; public access blocked; owner-enforced; SSE-S3; TLS only; read by this distribution only |
| S3 logos bucket | `assets.tf` | as above, readable under `assets/`; incomplete uploads removed after a day |
| CloudFront distribution | `site.tf` | HTTP/2 and 3, IPv6, default certificate; AWS-managed cache and request policies only, so it stays eligible for the flat-rate plans; ignores an attached web ACL |
| CloudFront Functions | `site.tf`, `rewrite.js`, `headers.js`, `csp.txt` | routing; CSP, HSTS, frame, referrer and permissions headers |
| API Gateway HTTP API | `api.tf` | proxy route, throttled default stage |
| Lambda function | `api.tf` | Node.js 24, arm64, 512 MB, 15 s, reserved concurrency. Terraform installs a placeholder; the deploy workflow owns the code (`ignore_changes`) |
| Origin secret | `api.tf` | random value given to CloudFront (header) and Lambda (environment). Rotate: `terraform apply -replace=random_password.origin_secret` |
| DynamoDB table | `dynamodb.tf` | provisioned capacity, TTL, point-in-time recovery, deletion protection, `prevent_destroy` |
| Log group | `api.tf` | kept `log_retention_days` |
| Deploy role | `deploy.tf` | for the deploy workflow on `main` only |

The Lambda function's environment: `APP_TABLE`, `APP_ASSETS_BUCKET`, `APP_ORIGIN_SECRET`.

## Identities and permissions

```mermaid
flowchart LR
  pr["Workflow on a<br/>pull request"]:::external
  mainplan["Plan job on main"]:::external
  apply["Apply job in environment<br/>terraform-production"]:::external
  deploy["Deploy job on main"]:::external

  rplan["ci-&lt;app&gt;-plan<br/>read only"]:::boot
  rapply["ci-&lt;app&gt;-apply<br/>write, this app only"]:::boot
  rdeploy["&lt;app&gt;-deploy<br/>publish code and files"]:::aws
  rapi["&lt;app&gt;-api<br/>runtime"]:::aws
  boundary{{"ci-&lt;app&gt;-boundary<br/>ceiling for app roles"}}:::boot
  fn["Lambda"]:::aws

  pr --> rplan
  mainplan --> rplan
  apply --> rapply
  deploy --> rdeploy
  fn --> rapi
  rapply -- "creates, only with<br/>the boundary" --> rdeploy
  rapply --> rapi
  boundary -. limits .-> rdeploy
  boundary -. limits .-> rapi

  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#fff
  classDef aws fill:#1168bd,stroke:#0b4884,color:#fff
  classDef boot fill:#5b4a9e,stroke:#3d3170,color:#fff
```

| Role | Trusted when | May |
|---|---|---|
| `ci-<app>-plan` | this repository, pull request or `main` | read this app's configuration and its state |
| `ci-<app>-apply` | this repository, environment `terraform-production` | manage resources named `<app>-*` (CloudFront and API Gateway limited by tag); write only `app/` state; never edit `ci-*` roles or remove a boundary |
| `<app>-deploy` | this repository, `main` | write the site bucket, invalidate the distribution, update the function's code |
| `<app>-api` | Lambda | read and write the table and logos, write its logs |

Naming is the security boundary: the app owns `<app>-*`, while the pipeline's roles and state (`ci-*`, `tfstate-*`) fall outside that pattern. A new AWS service needs its permissions added to `bootstrap/iam.tf` (and the owner to run the bootstrap) before `terraform/` can use it.

## State

One versioned, encrypted bucket with S3 lock files: `bootstrap/terraform.tfstate` and `app/terraform.tfstate`. Old versions expire after 90 days. The app state contains the origin secret, so treat state as sensitive.

## Capacity, protection and cost

| Control | Setting (`site.config.json`) | Effect |
|---|---|---|
| API request rate | `api_throttle_rate_limit`, `api_throttle_burst_limit` | excess requests get 429 |
| Concurrent functions | `lambda_reserved_concurrency` | ceiling on parallel cost |
| Table capacity | `dynamodb_read_capacity`, `dynamodb_write_capacity` (+5 index) | stays in the always-free 25 units; bursts are throttled and retried |
| Log retention | `log_retention_days` | bounds log storage |

At low traffic nearly everything is inside always-free allowances. Exceptions: API Gateway is free only for an account's first 12 months (then about US$1 per million requests); S3 storage and point-in-time recovery cost fractions of a cent. There is no web application firewall, access logging, alarm or budget alert.

## Recovery

| Lost | Recover by |
|---|---|
| Site files | run the deploy workflow |
| Function code | run the deploy workflow |
| Table data | DynamoDB point-in-time recovery (35 days) restores into a **new** table; copying it back is manual |
| Logos | upload again |
| Infrastructure | apply Terraform; protected resources must be unprotected deliberately before removal |

# Setup: run your own copy

## You need

- An AWS account and administrator credentials on your computer (`aws sts get-caller-identity` works).
- A GitHub repository holding this code that you administer. Public repositories get branch protection, approval gates and code scanning free; private ones need a paid GitHub plan for those.
- Terraform 1.10 or later, Node 22 or later, the GitHub CLI (`gh auth login`), `curl`, and `jq` (optional).

## 1. Get the code into your repository

Use **Use this template** or fork on GitHub, or create an empty repository and push a clone to it. Then clone yours.

## 2. Edit `site.config.json`

| Setting | Meaning |
|---|---|
| `app_name` | Prefix of every AWS resource (3–38 lower case letters, digits, dashes). The site bucket is `<app_name>-<account id>` |
| `aws_region` | Where everything lives |
| `github_owner`, `github_repo` | Your repository |
| `github_admin_user` | Who approves Terraform applies |
| `github_repo_visibility` | `public` or `private` |
| `create_github_oidc_provider` | `true` if your AWS account has **no** GitHub OIDC provider yet, `false` if it has one (only one is allowed per account). Check: `aws iam list-open-id-connect-providers` |
| `site_name`, `tagline`, `default_time_zone` | Shown on the site |
| `api_throttle_rate_limit`, `api_throttle_burst_limit` | The most requests per second the API accepts (also a ceiling on abuse costs) |
| `lambda_reserved_concurrency` | Most copies of the API that run at once. New AWS accounts with a limit of 10 must use `-1` |
| `dynamodb_read_capacity`, `dynamodb_write_capacity` | Table capacity; with the index's 5 units, up to 20 stays in the always-free 25 |
| `log_retention_days` | How long API logs are kept |

Nothing else in the repository names an account or an owner. The GitHub settings assume your repository uses GitHub's immutable OIDC subject, the default for new repositories; for an older repository turn it on first:

```sh
gh api repos/OWNER/REPO/actions/oidc/customization/sub    # "use_immutable_subject" should be true
gh api -X PUT repos/OWNER/REPO/actions/oidc/customization/sub -F use_default=true -F use_immutable_subject=true
```

Commit the change and push it to `main` (before the next step, `main` is not yet protected).

## 3. Bootstrap (once, from your computer)

```sh
./scripts/bootstrap.sh
```

It shows a plan and asks before applying. It creates the Terraform state bucket (`tfstate-<app_name>-<account>`), the roles GitHub Actions uses (`ci-<app_name>-plan`, read-only, and `ci-<app_name>-apply`, limited to this app) and your repository's settings: branch protection, the `terraform-production` approval environment, allowed actions and the Actions variables.

The GitHub token comes from `gh auth token`, or set `GITHUB_TOKEN`. A fine-grained token limited to this repository needs read and write access to **Administration**, **Contents**, **Environments**, **Pull requests**, **Variables** and **Workflows**.

## 4. Create the infrastructure

In your repository: **Actions → Terraform apply → Run workflow**. Review the plan, then approve the apply (**Review deployments**). The apply starts the first deploy. The site's address is in the deploy run's summary.

## 5. Create the site admin

```sh
npm ci
node scripts/create-site-admin.js
```

It prints a random password for `siteadmin` once and creates the demo collection. Sign in at `<site>/admin/` and change the password. Run it again to reset a lost password.

## Day to day

Open a pull request; merge it when the checks pass. If it changed `terraform/` or `site.config.json`, the **Terraform apply** run waits for `github_admin_user`: read its plan, then choose **Review deployments** to approve or reject. Nothing in AWS changes until then. Everything else deploys by itself.

### Who can approve

GitHub only sees accounts and tokens. Anything holding the approver's token (a script or a coding agent on their computer) can act as them, and a token that administers the repository can also change the approval rule itself. Give such tools a separate token limited to **Contents** and **Pull requests** (plus **Workflows** if they edit workflows), without administration or deployment rights, and no AWS administrator credentials. Check the limits by confirming that token cannot approve a waiting run.

### Changing bootstrap (settings, CI roles, permissions)

Edit `terraform/bootstrap/` (or a setting it reads), merge, then run `./scripts/bootstrap.sh` from your computer. CI cannot apply it: it holds the keys to CI itself. A new AWS service needs its permissions added to `terraform/bootstrap/iam.tf` first.

### Terraform on your computer

```sh
cd terraform
terraform init -backend-config="bucket=tfstate-<app_name>-<account>" -backend-config="region=<region>"
terraform plan -var 'github_oidc_subject_prefix=<value of the OIDC_SUBJECT_PREFIX Actions variable>'
```

## Cost

At a small club's traffic everything sits inside AWS's always-free allowances (CloudFront, Lambda, DynamoDB provisioned capacity, CloudWatch logs) or costs cents: API Gateway is free for a new account's first 12 months and then about US$1 per million requests; S3 storage and DynamoDB point-in-time recovery are fractions of a cent. For a fixed-cost CDN with a firewall, the distribution is eligible for CloudFront's flat-rate Free plan (choose it in the CloudFront console).

An AWS budget alert is worth adding in the Billing console; it is not managed here, to keep email addresses out of the repository.

## Custom domain

Not configured: the site is served from a `*.cloudfront.net` address (the `site_url` Terraform output).

## Removing a deployment

The data table, state bucket and repository are protected against deletion (`prevent_destroy`, deletion protection). To remove a deployment, turn those off deliberately, empty the buckets, then destroy `terraform/` before `terraform/bootstrap/`.

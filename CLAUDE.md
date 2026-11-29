# CLAUDE.md

A public site where swim clubs build and share swim programmes. Spec: `docs/requirements.md`; API: `docs/api.md`; wiring: `docs/setup.md`; design: `docs/security.md`. Keep them in step with the code.

## Rules

- Self-contained and generic: every deployment setting lives in `site.config.json`. Never hardcode an account, owner, domain or club in code, Terraform or workflows.
- This repository is public. Never commit personal details or club data: `docs/claude-instructions.md`, `docs/raw-archive/` and `docs/import/` stay local. No secrets in git or GitHub.
- Commit with the GitHub no-reply address, never a personal email.
- `main` is protected: one branch and one pull request per change, squash merged. After a merge, pull `main` and delete the local branch.
- AWS resources are named `<app_name>-*`; CI roles and state (`ci-*`, `tfstate-*`) belong to `terraform/bootstrap/`, applied only from an admin computer with `scripts/bootstrap.sh`. App roles must set the permissions boundary. A new AWS service needs `bootstrap/iam.tf` first; never widen CI permissions without saying so.
- GitHub settings change in `terraform/bootstrap/github.tf`, not in the UI. Required checks there must match job names. New third-party actions: pin by SHA and add to `patterns_allowed`.
- **Terraform deployments belong to the repository owner.** Every apply needs the owner's own approval. Claude and other agents never approve or reject a pending deployment, never run `scripts/bootstrap.sh` or `terraform apply`, and never change the `terraform-production` environment, the rulesets or the CI roles, even when their credentials would allow it. A pull request that changes `terraform/` or `site.config.json` says so in its description; after the merge, give the owner the link to the waiting run and stop there.

## Code

- Wording: people see **collection**; code, routes, test ids and stored data say `set`. Never show "set" for a collection in the site or the documentation.
- Rules are pure functions in `api/lib/`; data access is `api/repo.js` over the store interface in `api/store/memory.js` (`tests/store/contract.js` is the contract).
- Every club route goes through `loadManagedClub`; public routes through `loadPublicClub`. `/api/public/*` is cached for everyone: nothing personal. API errors avoid 403/404. `tests/api/security.test.js` must pass for any new route without being weakened.
- Pages: no inline script, style or handlers; no `innerHTML`; find elements by `data-testid`; fit a 360 px phone (`t.fits` in browser tests).
- Reserved club addresses live in both `api/lib/slug.js` and `terraform/rewrite.js`.
- CloudFront must stay eligible for flat-rate plans: AWS-managed policies only, at most 5 cache behaviours.
- Before a PR: `npm test` and `npm run test:browser`.

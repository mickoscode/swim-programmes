# Security design

## Pipeline and AWS

- No stored cloud keys or GitHub secrets. Workflows assume roles through OIDC, with trust pinned to this repository's immutable ID: plan (read-only; pull requests and `main`), apply (only the approved `terraform-production` environment), deploy (only `main`).
- The apply role can write only resources named or tagged as this app's, and only the app's own state file. Roles it creates must carry a permissions boundary; it cannot edit the CI roles or the boundary.
- Terraform changes are applied only after the repository owner approves the waiting run (see "Who can approve" in [setup](setup.md): the control is only as strong as the separation between their credentials and everyone else's).
- `main` needs a pull request and passing checks, with no bypass; release tags cannot be moved. Only GitHub's and a short list of third-party actions may run, pinned to commits. Fork pull requests wait for approval and get no AWS access.

## Site

- Private S3 buckets read only by CloudFront; TLS required.
- Content-Security-Policy allows only the site's own files (the app manifest included); HSTS, no framing, no sniffing.
- The API accepts only requests carrying a secret header that CloudFront adds, is throttled, and caps concurrent copies.
- DynamoDB has point-in-time recovery and deletion protection.

## Accounts and input

- Passwords hashed with scrypt; sessions stored as hashes and tied to one account (a reused username never inherits them); recovery codes shown once and stored as hashes; sign-in, registration, recovery, suggestion, clone and search rate limits keyed on a hash of the visitor's address.
- Every club route checks ownership; someone else's club looks like it does not exist (`tests/api/security.test.js` enumerates the routes).
- User text is only ever added to pages as text; links must be `http(s)`. Uploaded logos are identified by their own bytes; SVG is not accepted.

## Things to know

- Anyone can vote on and review the programmes on a next swim page. Rude-word and link filtering is basic and there is no off switch. A club's admin can delete a written review from that page (only while the programme is shown there).
- Anyone can register and publish content while registration is open, and anyone can suggest a programme while suggestions are open. The site admin can close both, hide or delete clubs and suspend accounts.
- Distributed abuse can exhaust the API's throttle or the table's capacity and slow the site; costs stay capped.
- The administrator of the GitHub repository and the AWS account is trusted completely.

Report a problem privately through the repository's **Security** tab.

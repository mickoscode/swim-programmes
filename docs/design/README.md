# Design

How the site works and how its code and AWS resources fit together, for the person who has to change it next.

The diagrams follow the [C4 model](https://c4model.com): zoom in one level at a time. They are written in [Mermaid](https://mermaid.js.org) and drawn by GitHub (and most Markdown editors).

| Read | For |
|---|---|
| [1. System context](01-context.md) | Who uses the site and what it depends on (C4 level 1) |
| [2. Containers](02-containers.md) | The deployable parts and how a request travels between them (level 2) |
| [3. API components](03-components-api.md) | Inside the Lambda function (level 3) |
| [4. Web components](04-components-web.md) | Inside the browser application (level 3) |
| [5. Code](05-code.md) | The key abstractions, interfaces and rules (level 4) |
| [6. Data model](06-data-model.md) | Entities, DynamoDB keys, access patterns |
| [7. Runtime flows](07-runtime-flows.md) | Step by step: viewing a swim, signing in, saving, reviewing |
| [8. AWS infrastructure](08-aws-infrastructure.md) | Every AWS resource, permissions, caching, limits, cost |
| [9. Delivery pipeline](09-delivery-pipeline.md) | Bootstrap, pull requests, approval, deployment |
| [10. Maintaining it](10-maintenance.md) | Where to make common changes, tests, traps |

Related: [setup](../setup.md), [requirements](../requirements.md), [API reference](../api.md), [security](../security.md), [import](../import.md).

## The system in one paragraph

A static website (plain HTML, CSS and JavaScript modules) sits in a private S3 bucket behind CloudFront. The same CloudFront distribution forwards `/api/*` to one Node.js Lambda function through API Gateway, and serves uploaded club logos from a second bucket at `/assets/*`. All data lives in one DynamoDB table. GitHub Actions tests every pull request, applies Terraform after the owner's approval, and publishes code on merge. Every deployment setting is in [`site.config.json`](../../site.config.json).

## Reading the diagrams

| Style | Meaning |
|---|---|
| Dark blue, rounded | A person |
| Blue | Part of this system |
| Grey | Something outside this system |
| Dashed box | A boundary: a system, a container or an AWS account |
| Solid arrow | "uses" or "calls", labelled with what and how |

Names in `<angle brackets>` come from your configuration: `<app>` is `app_name` in `site.config.json`, `<account>` the AWS account id.

## Words

| Word | Meaning | In code |
|---|---|---|
| Programme | One swim session: times, day, title, text | `programme` |
| Collection | A group of programmes. A club has one active collection | `set` |
| Group | A swim squad. Each club has exactly one today ("Main") | `group` |
| Schedule | How the active collection's programmes map to dates | `schedule` |
| Club address | The `/<club>/` part of a club's pages | `slug` |
| Demo collection | The template copied into every new club | club id `demo` |

## Keeping these documents true

Change the relevant page in the same pull request as the code. Diagrams are text, so they show up in diffs.

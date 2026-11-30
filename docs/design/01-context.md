# 1. System context (C4 level 1)

```mermaid
flowchart TB
  swimmer(["<b>Swimmer</b><br/>no account"]):::person
  clubadmin(["<b>Club admin</b><br/>manages one club"]):::person
  siteadmin(["<b>Site admin</b><br/>manages everything"]):::person
  owner(["<b>Repository owner</b><br/>maintains and operates"]):::person

  system["<b>Swim Programmes</b><br/>[Software system]<br/>Clubs build and share swim programmes"]:::system

  github["<b>GitHub</b><br/>[External system]<br/>Source, tests, deployment"]:::external
  aws["<b>AWS</b><br/>[External platform]<br/>Hosting and data"]:::external

  swimmer -- "Reads swims, suggests<br/>programmes, reviews (HTTPS)" --> system
  clubadmin -- "Builds collections, sets the<br/>schedule, exports (HTTPS)" --> system
  siteadmin -- "Manages clubs, accounts,<br/>settings, demo collection" --> system
  owner -- "Merges pull requests,<br/>approves infrastructure" --> github
  github -- "Tests and deploys<br/>(OpenID Connect, no stored keys)" --> aws
  system -. "runs on" .-> aws

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#fff
```

## People

| Person | Signs in? | Can |
|---|---|---|
| Swimmer | No | See every club: next swim, earlier and later swims, archive. Copy and share. Suggest a programme. Vote and comment. |
| Club admin | Username and password | Everything about their own club: programmes, collections, schedule, details, logo, export, deleting review comments. Clone from any club. |
| Site admin (`siteadmin`) | Username and password | Everything a club admin can, for any club; accounts; registration and suggestion switches; the About page; the demo collection. |
| Repository owner | GitHub and AWS | Approves Terraform applies, runs the bootstrap, creates the site admin, runs data scripts. |

## Boundaries

- **No third parties at run time.** Pages load nothing from other origins (enforced by the Content-Security-Policy), there is no email, analytics or external login.
- **Public by design.** Every club and its programmes can be read, and cloned, by anyone.
- **No personal data is asked for.** Accounts are a username and password. Names typed into programmes and reviews are public.

# 4. Web components (C4 level 3)

Plain ES modules; each HTML page loads exactly one entry script. No framework, bundler or runtime dependency: `scripts/build.js` copies `web/` to `dist/`, fills `{{SITE_NAME}}` and `{{TAGLINE}}`, and writes `js/site-config.js`.

## Pages and entry scripts

| Address | HTML | Entry script |
|---|---|---|
| `/` | `index.html` | `home.js` |
| `/help/`, 404 | `help/index.html`, `404.html` | `static-page.js` |
| `/about/` | `about/index.html` | `about.js` |
| `/<club>/` | `_club/index.html` | `club-home.js` |
| `/<club>/next/` | `_club/next/index.html` | `club-next.js` |
| `/<club>/archive/` | `_club/archive/index.html` | `club-archive.js` |
| `/<club>/suggest/` | `_club/suggest/index.html` | `club-suggest.js` |
| `/admin/` | `admin/index.html` | `admin-home.js` |
| `/admin/club/?id=` | `admin/club/index.html` | `admin-club.js` |
| `/admin/site/` | `admin/site/index.html` | `admin-site.js` |

## Public pages

```mermaid
flowchart TB
  subgraph pages["Entry scripts"]
    home["home.js"]:::entry
    chome["club-home.js"]:::entry
    cnext["club-next.js"]:::entry
    carch["club-archive.js"]:::entry
    csug["club-suggest.js"]:::entry
  end

  clubpage["<b>club-page.js</b><br/>club address, load data,<br/>header, not-found"]:::component
  reviews["<b>reviews.js</b><br/>thumbs, comments, delete"]:::component
  card["<b>programme-view.js</b><br/>one programme"]:::component
  clip["<b>clipboard.js</b> + icons.js<br/>copy and share buttons"]:::component
  text["<b>plain-text.js</b>"]:::component
  md["<b>markdown.js</b><br/>safe formatting"]:::component
  layout["<b>layout.js</b><br/>header, footer, messages"]:::component
  account["<b>account.js</b><br/>Sign in, Admin, Sign out"]:::component
  apijs["<b>api.js</b><br/>fetch, never throws"]:::component

  chome --> clubpage
  cnext --> clubpage
  carch --> clubpage
  csug --> clubpage
  home --> layout
  home --> apijs
  clubpage --> layout
  clubpage --> apijs
  cnext --> card
  cnext --> reviews
  cnext --> clip
  cnext --> text
  carch --> card
  carch --> clip
  carch --> text
  csug --> card
  card --> md
  layout --> account
  account --> apijs
  reviews --> account
  reviews --> apijs

  classDef entry fill:#1168bd,stroke:#0b4884,color:#fff
  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000
```

## Installed app

A club's pages can be installed on a phone. There is no separate app code and no service worker.

- `club-page.js` links each club page to the club's manifest, which the API builds (name, start page, scope `/<club>/`, icons).
- `app-mode.js` sets `inApp` when the page runs full screen from its icon. `layout.js` then shows only Next and Archive with no account button or footer, and `reviews.js` leaves out the written-review form and admin controls. This is presentation only, not access control.
- The icons are ordinary files under `/assets/`; `web/img/app-192.png` and `app-512.png` stand in for clubs without their own.

## Admin pages

```mermaid
flowchart TB
  ahome["admin-home.js<br/>sign in, my club, account"]:::entry
  aclub["admin-club.js<br/>tabs chosen by the # part"]:::entry
  asite["admin-site.js<br/>site admin"]:::entry

  sets["admin-tab-sets.js<br/>collections, programme editor"]:::component
  clone["admin-tab-clone.js<br/>browse, search, clone"]:::component
  sched["admin-tab-schedule.js<br/>active collection, mode, swim days"]:::component
  clubtab["admin-tab-club.js<br/>details, logo, app icon,<br/>export, delete"]:::component
  icon["app-icon.js<br/>draws the app icons"]:::component
  export["export.js"]:::component
  shrink["image-shrink.js<br/>resize in the browser"]:::component
  shell["<b>admin-shell.js</b><br/>session, header, form helpers"]:::component
  apijs["api.js"]:::component

  ahome --> shell
  asite --> shell
  aclub --> shell
  aclub --> sets
  aclub --> clone
  aclub --> sched
  aclub --> clubtab
  clubtab --> export
  clubtab --> shrink
  clubtab --> icon
  icon --> shrink
  shell --> apijs
  export --> apijs

  classDef entry fill:#1168bd,stroke:#0b4884,color:#fff
  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000
```

The club manager is one page whose view is the address after `#`:

| `#` | View |
|---|---|
| `sets` (default) | list of collections |
| `set/<id>` (`-` = drafts) | one collection |
| `set/<id>/new`, `set/<id>/p/<programme>` | programme editor |
| `clone`, `schedule`, `club` | the other tabs |

The demo collection is edited with the same page (`?id=demo`), without the "My club" tab.

## Shared helpers

`dom.js` (`el()` builds every element), `format.js` (dates such as "Fri 13th Jan"), `errors.js` (error code to sentence), `timezones.js`, `site-config.js` (generated).

## Rules every page follows

- **Text is only ever added as text.** `el()` and `textContent`; no `innerHTML`. `markdown.js` builds nodes itself and links only `http(s)` addresses.
- **No inline script or style**, and nothing from another origin: the Content-Security-Policy in `terraform/csp.txt` blocks it.
- **Phone first.** Every page must fit a 360 px screen; browser tests measure it.
- **Tests find elements by `data-testid`,** not wording.
- **Dates are calendar dates in the club's time zone**, computed by the API. The browser never converts them.
- **Who is signed in** cannot be read from the HttpOnly cookie, so `account.js` keeps a note in `localStorage`. Only then do public pages call the API about the session, keeping visitors' page views cheap.
- **What a public page remembers on the device:** that note, and which programmes this browser has voted on.

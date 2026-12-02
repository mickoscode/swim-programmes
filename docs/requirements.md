# Requirements and behaviour

## People

- **Swimmer** (no account): browses any club, sees the next swim and the archive, suggests programmes.
- **Club admin** (username and password): manages their own club. One club per account unless the site admin raises it.
- **Site admin** (`siteadmin`): manages every club and account, site settings, the About page and the demo collection.

A **collection** (of programmes) is called a `set` in the code, API addresses and stored data.

## Pages

| Address | Content | Header | Footer |
|---|---|---|---|
| `/` | logo, tagline, how it works, clubs (oldest first) | home, help | home, about |
| `/help/`, `/about/` | guides; about text (editable by the site admin) | home, help | home, about |
| `/<club>/` | one row with the logo on the left and the name over the tagline beside it; then the description | club name, next swim, archive, suggest, clubs, help | home, about |
| `/<club>/next/` | the next swim (and the one on now), each with its reviews; the heading is one line, "Next swim:" on the left and the underlined time and date on the right | as above | |
| `/<club>/archive/` | active collection first, then others (sort by last modified, the default, or name, chosen with radio buttons); collections open and close; copy and share buttons | as above | |
| `/<club>/suggest/` | suggestion form (author required) and the suggestions so far | as above | |
| `/admin/`, `/admin/club/`, `/admin/site/` | sign in, club management, site administration | admin menu | home, about |

Every page has a **Sign in** / **Sign out** button at the top right of the header. Sign in leads to `/admin/`; signing out on a public page stays on it. Signed in, public pages also show an **Admin** button beside it: on a club the person manages it opens that club's management page, elsewhere `/admin/`.

## Installed app

A phone can install a club's pages as an app (Chrome: **Install app**). It is named after the club, opens on the next swim and fills the screen. No app store is involved, and it needs a connection.

- The icon is made in the admin's browser from the club's logo: square, on white, with the picture inside the middle circle. A different picture can be chosen on the **My club** tab; it then stays when the logo changes. Without an icon, the site's own is used.
- Opened from its icon, the app is a swimmer's view: the menu has only Next, Archive and Suggest; there is no footer, sign-in or admin control (so a written review cannot be deleted there). Reviews, thumbs and suggestions work as on the website.
- The website itself is unchanged.

## Data

- **Programme**: id, group id, collection id (or none), start and end time (HH:mm, end after start), day (1–31, `*`, or 32–99 for extras), month (1–12 or `*`), year (yyyy or `*`), title (default "Programme <day>"), details (simple Markdown), author (optional, 100 characters), distance in metres (optional).
- A programme belongs to **one collection or none**. Cloning makes an independent copy. Programmes in no collection are never shown to swimmers.
- **Collection**: id, name (100 characters), details (optional), created and modified times, its programmes.
- **Group**: each club has one group, "Main", which holds the active collection and the schedule. A collection is active because its group points at it, so a group can never have two. More groups can be added later without changing stored programmes.
- **Club**: address (fixed after creation), name, tagline, description (Markdown with links), logo, app icon, time zone. The time zone is never shown to swimmers; all dates and times are in club time.

## A new club

Gets a copy of the demo collection (active, with the demo's schedule) and an empty, inactive Suggestions collection. Suggestions are added to it with the next free day number and the active collection's times. If it is deleted, the next suggestion recreates it.

## Earlier and later swims

On the next swim page, « and » step one swim at a time through the schedule (day of month and exact date), up to 400 days either way, with "Back to next swim". Reviews can be left on the swim shown, including one that has finished. Earlier swims are what the current schedule and active collection say, not a record of what was swum. A random schedule has no arrows.

## Copying and sharing on the archive

- Each collection and each programme has a copy button that puts it on the clipboard as plain text, exactly as typed: title, "by" author, distance and programme; a collection is its name and description followed by its programmes, separated by `---`.
- The programme on the next swim page has the same copy button, and a share button that copies the link to that swim (`/<club>/next/?on=<date>&swim=<id>`). If the swim cannot be shown that way (a random schedule, or the schedule has changed) the link leads to the next swim.
- Each collection has a share button that copies its link, `/<club>/archive/?collection=<id>`. That page lists the linked collection first and open, then the active one. An unknown id gives the usual page. A link stops working if the collection is deleted.

## Export

A club's admin (and the site admin) can download one JSON file from **My club → Export**:

```json
{
  "format": "swim-programmes/club", "version": 1, "exported": "<time>",
  "club": { "name": "", "address": "", "timeZone": "" },
  "schedule": { "mode": "day", "swimDays": [2, 4, 6] },
  "collections": [{ "id": "", "name": "", "details": "", "suggestions": false, "active": true, "created": "", "modified": "", "programmes": [
    { "id": "", "day": 1, "month": "*", "year": "*", "start": "05:30", "end": "06:30", "title": "", "author": "", "distance": null, "details": "" }
  ] }],
  "drafts": []
}
```

`drafts` are programmes in no collection; `swimDays` run from 1 (Monday) to 7 (Sunday). Reviews, the logo, the club's description and accounts are not included. There is no import yet.

## Reviews

Just for fun, on the next swim page only, with no account. Under each programme shown: thumbs up and thumbs down with their counts, written reviews (newest first), and a "Tell us how you really feel" form (name up to 40 characters, comment up to 500, both required).

- Reviews belong to the programme: they show whenever it comes up again, stay when it moves to another collection, and are removed when it is deleted. A clone starts with none.
- A browser can vote once on a programme each time it comes up.
- Rude words and links are refused (a basic filter, not a guarantee). The newest 50 written reviews of a programme are kept.
- The club's admin (and the site admin), when signed in, sees a Delete button under each written review on the next swim page. Reviews also go when their programme (or club) is deleted; thumbs cannot be removed one by one.

## Schedules

The next swim is the first from the active collection that starts after now. A swim in progress is also shown, as "On now". "No programme found" appears only when the active collection is empty.

- **Day of month**: day must match (or `*`); month and year are ignored. Days above 31 never match. Each day of the week can be switched on or off (all on by default, at least one on); only dates on enabled days have a swim, so the other dates' programmes are skipped that month. The choice is kept while another schedule is in use, and the demo collection's choice is copied to new clubs.
- **Exact date**: day, month and year must match (`*` matches any). If nothing lies ahead, the latest past swim is shown.
- **Random**: one programme a day, the same for everyone; moves to the next day once that swim has started. The admin's Random button picks another for that date.

## Text formatting

Lines starting `- ` are bullets; `**bold**`, `*italic*` or `_italic_`, `__underline__`, line breaks and emojis. Descriptions and the About page also turn web addresses and `[words](https://…)` into links. HTML is shown as text.

## Limits

100 collections and 3000 programmes per club, 100 programmes per collection (and per suggestions list), 4000 characters per programme, logo up to 300 KB after resizing in the browser. Suggestions: 5 an hour per visitor, 30 a day per club. Votes: 60 an hour per visitor address (15 a day on one programme), 500 a day per club. Written reviews: 8 an hour per visitor address, 60 a day per club.

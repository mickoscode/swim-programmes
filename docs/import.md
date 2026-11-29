# Importing a swim archive

A one-off way to create a club and load many collections from text files. Keep your data out of git: `docs/import/` and `docs/raw-archive/` are ignored.

## Files

One `.txt` file per collection, with the year in the file name:

```text
2031 - Year of the Example

1. Optional title
400 WU
- 4 x 100

2.
300 WU
```

The collection is named `<year> <first line without its year>`. A programme starts with its number followed by `.` `)` `:` `*` or `(`, numbers in order. `31(b)`, `0` or numbers above 31 become days 32, 33, … Empty or placeholder bodies (`-`, `xxx`) become "Programme coming soon".

## Settings

`docs/import/my-club.json` (paths are relative to this file):

```json
{
  "club": { "slug": "my-club", "name": "My Club", "tagline": "", "descriptionFile": "description.md", "timeZone": "Australia/Perth" },
  "owner": "my-club-admin",
  "archiveFolder": "../raw-archive",
  "aboutFile": "about.md",
  "start": "06:00",
  "end": "07:00",
  "authors": [{ "from": 2020, "to": 2031, "author": "Coach" }],
  "activeYear": 2031,
  "schedule": "day",
  "weekdays": [1, 3, 5]
}
```

`descriptionFile`, `aboutFile` and `weekdays` (swim days for the day schedule, 1 Monday to 7 Sunday; every day if left out) are optional. `about.md` sets the site's About page if it is still the standard one.

## Run

With AWS credentials for the account, after the site admin and demo collection exist:

```sh
node scripts/import-club.js docs/import/my-club.json          # preview
node scripts/import-club.js docs/import/my-club.json --yes    # import
```

It creates the owner account if needed, with a password nobody knows: set one with **Site admin → Reset password** and give it to the club's admin. Running again leaves existing collections alone (except ones a failed run left short). `--replace` reloads every collection from the files, discarding edits made on the site, and rewrites the About page. The active collection and schedule are chosen only when the club is created.

# 6. Data model

## Entities

```mermaid
erDiagram
  USER ||--o{ CLUB : owns
  USER ||--o{ SESSION : "is signed in with"
  CLUB ||--|| ADDRESS : "is reached by"
  CLUB ||--|{ GROUP : has
  CLUB ||--o{ COLLECTION : has
  GROUP |o--o| COLLECTION : "active (one at most)"
  COLLECTION ||--o{ PROGRAMME : contains
  CLUB ||--o{ PROGRAMME : "drafts, in no collection"
  PROGRAMME ||--o| VOTES : counts
  PROGRAMME ||--o{ COMMENT : "reviewed by"

  USER {
    string name PK
    string uid
    string role "site-admin or club-admin"
    string status "active or suspended"
    int maxClubs
    int sessionGen
    string passwordHash
    list recovery "hashes"
    list notices
  }
  CLUB {
    string id PK
    string slug
    string owner
    string name
    string tagline
    string description
    string timeZone
    string logo
    map icon "custom, small, large"
    string status "active or hidden"
    number createdAt
  }
  GROUP {
    string id "main"
    string activeSetId
    map schedule "mode, weekdays, override"
  }
  COLLECTION {
    string id PK
    string groupId
    string kind "normal or suggestions"
    string name
    string details
    number createdAt
    number modifiedAt
  }
  PROGRAMME {
    string id PK
    string setId "or -"
    string groupId
    string start "HH:mm"
    string end "HH:mm"
    any day "1-99 or *"
    any month "1-12 or *"
    any year "yyyy or *"
    string title
    string details
    string author
    int distance "metres or null"
  }
  COMMENT {
    string name
    string comment
    number at
  }
  VOTES {
    int up
    int down
  }
```

A collection is "active" only because its group points at it. There is no `is-active` field to get out of step, and a group cannot have two.

## DynamoDB layout (single table)

Keys are `PK` and `SK`; the record itself is the attribute `data`. One global secondary index (`gsi1`) lists users and clubs. The attribute `ttl` expires sessions and counters. Defined in `api/repo.js`.

| `PK` | `SK` | Record | Index (`gsi1pk` / `gsi1sk`) |
|---|---|---|---|
| `U#<name>` | `U` | user | `USERS` / name |
| `SESS#<token hash>` | `S` | session (expires) | |
| `RATE#<key>` | `<time window>` | counter (expires) | |
| `SITE` | `SETTINGS` | registration and suggestion switches | |
| `SITE` | `ABOUT` | About page text | |
| `SLUG#<address>` | `S` | club id | |
| `C#<club>` | `META` | club | `CLUBS` / created time and id |
| `C#<club>` | `G#<group>` | group | |
| `C#<club>` | `S#<collection>` | collection | |
| `C#<club>` | `P#<collection or ->#<programme>` | programme | |
| `C#<club>` | `R#<programme>#up` or `#down` | vote counter | |
| `C#<club>` | `R#<programme>#c#<time>#<random>` | comment | |

Everything about a club shares one partition key, so deleting a club is one query and a series of deletes.

## Access patterns

| Need | Operation |
|---|---|
| Club by address | get `SLUG#…`, then get `C#…/META` |
| Next swim | get group; query `P#<active>#`; query `R#<programme>#` for each swim shown |
| Archive list | query `S#`; query `P#` (to count) |
| One collection | get `S#…`; query `P#<id>#` |
| All clubs, all users | query the index |
| Search | for each public club: query `S#` and `P#` |
| Count a rate limit | atomic increment |

Public reads use eventually consistent queries (half the cost); admin reads are strongly consistent.

## Behaviour that spans records

All of it is in `repo.js`.

| Action | What happens |
|---|---|
| Create club | claim the address (conditional write), write the club, copy the demo collection and its schedule, write the group, create "Suggestions" |
| Move a programme | write under the new collection's key, delete the old one; its id, and so its reviews and links, stay |
| Delete programme | delete its reviews, then it |
| Delete collection | refused if active; programmes deleted (with reviews) or first moved to drafts |
| Delete club | delete its picture files, every record under it, and its address |
| Delete account | delete its clubs, then the user; sessions become invalid |
| Clone | new ids; no reviews are copied |

These are **not transactions**. An interrupted operation can leave part of its work behind (for example a claimed address with a half-made club). At this size that is accepted.

## Limits

100 collections and 3000 programmes per club; 100 programmes per collection added one at a time or moved (100 for suggestions); 4000 characters of programme text; 50 newest comments per programme; logo 300 KB; app icons 80 KB (192 px) and 360 KB (512 px).

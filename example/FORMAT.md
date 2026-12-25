# The files

Plain tables and text. They can be read without any app. Only `ancestors.csv` is required.

Tables are CSV with a header row. Text that contains a comma goes in "quotation marks". The order of the columns doesn't matter, and extra columns are ignored. The app uses only what the columns say. It reads nothing out of the prose, so a new date or place also goes in its column.

## Numbers

The person the tree starts from is A-1. The father of A-n is A-2n and the mother is A-2n+1, so A-6 is the mother's father. Every line must be unbroken: a person appears only if their child has a row too.

## ancestors.csv: one row per person

| Column | What goes in it |
|---|---|
| Ahnentafel | The number, without "A-" |
| Relation | Such as "Maternal grandfather" |
| Name / Title | The full name. For someone not yet identified: "Wife of Jón Hallsson" or "Parents of Clara Rojas" |
| Same As | The number of the same person elsewhere in the tree, when cousins married |
| Called | The everyday name, if it is not the first one |
| Born | A year, or "about 1820", "before 1700", "after 1650". Leave it empty if unknown: the app then places the person by estimate and says so |
| Died, Married | A year, or empty |
| Origin | A key from `river.json`: where their birthplace is today |
| Status | `living`, `complete`, `partial`, `cold` or `low_confidence` |
| Confidence | `high`, `medium`, `low` or `unverified` |
| Summary | What the records say, and which records |
| Warming Evidence Needed | What would help next |
| Note | Why a value is what it is, for whoever edits the file. It isn't shown |

## life.csv: one row per event, for the map

| Column | What goes in it |
|---|---|
| Ahnentafel | The number |
| Year | Empty means the year of birth, or for "Died" the year of death |
| Place | A name from `places.csv` |
| What | A short label, such as "Born", "Married", "Lived" or "Sailed". "Assumed" is a starting place for someone with nothing on record |
| Note | Optional. Shown on the card |

## places.csv: the places on the map

| Column | What goes in it |
|---|---|
| Place | The name today, ending in the state or country |
| Lat, Lon | In degrees |
| Kind | `town`, `area` or `region` |
| Area | Its area in `borders.csv`. Empty if the place has always been in the same country |
| Since | The year the place was settled, if that matters |

## borders.csv: which country an area was in, and when

One row per period, in date order. A card then names the country at the time, and today's.

| Column | What goes in it |
|---|---|
| Area | A name of your own for places whose country changed together. Used in `places.csv` |
| From, To | Years. One period ends in the year the next begins. The last row has no To |
| Country | The country then. In the last row, today's |
| Source | Optional. Where this comes from |

## stories.md

One section per story. The number is part of the story's address, so it never changes and is never reused. The next story takes the next free number.

```markdown
## 1. The bakery that never closed (1950)

*On the river: A-4, 1950.*

**Confirmed.** Nora's grandfather Samuel (A-4)
```

The line under the heading says whose thread the story sits on, and in which year. Writing A-4 anywhere makes a link to that person.

## bios.md

A short life of each person, under a heading such as `## A-4 Samuel Example (1921–1990)`.

## crossings.csv and arrivals.md

Journeys to a new country, shown as ships. `Sure` is `confirmed`, `likely` or `possible`. `Year` and `Until` are the earliest and latest year. `When`, `From` and `Journey` are shown as written. `Section` is how the matching `##` heading in `arrivals.md` begins.

## river.json

- `title`
- `origins`: the places to color by, in the order shown. `"home": true` draws one in gray.
- `arrivals`: the wording for the ships, as `heading` and `note`.

## evidence/

Photos, scans, recordings and texts, linked from the files above as `[his card](evidence/A6-passenger-card-1947.jpg)`. Start the name with the person's number and use no spaces. Allowed: jpg, png, gif, webp, pdf, txt, md, mp3, m4a, wav, mp4 and mov, up to 50 MB each.

The website shows a file only if one of the files above links to it.

## Anything else

Other `.md` files are research notes. They are part of the family's record, but the website doesn't show them.

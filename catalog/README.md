# Quail Creek Plant Catalog: data schema

Files: `plants.json` (the main file, an array of plant objects) and `plants.csv` (the same data, with list fields joined by `"; "`. Sources are written as `Title <url>`). Full-size photos are in `photos/` (originals with EXIF in `originals/`); old Grok thumbnails are in `grok_photos/`.

Audience: older adults in Quail Creek (Green Valley, AZ). Use large type and plain language, and show safety_notes prominently.

| Field | Type | Meaning |
|---|---|---|
| id | string | URL-safe slug, unique |
| common_name | string | Main display name |
| other_names | string[] | Other common names |
| scientific_name | string | Botanical name (with notes where the taxonomy is unsettled) |
| family | string | Plant family |
| native_status | string | Native to AZ/Sonoran Desert, or planted, with origin |
| id_confidence | "high" \| "medium-high" \| "medium" \| "low" | How sure the ID is (from small photos plus research) |
| id_notes | string | What to check in person, including lookalikes |
| bloom_season | string | Bloom time in southern Arizona |
| wildlife_value | string | Birds, butterflies, moths, etc. |
| care_notes | string | Sun, water, frost, pruning |
| safety_notes | string | Spines, sap, toxicity to people and pets. Lines starting with CAUTION/DANGER should be highlighted |
| invasive_notes | string | Invasiveness concerns, if any |
| edibility_people | string | Whether people can eat it, with caveats; "No reliable source found." if unknown |
| toxicity_people | string | Poisoning risk to people (DANGER/CAUTION prefixes highlighted) |
| toxicity_dogs | string | Poisoning risk to dogs (ASPCA, Pet Poison Helpline, extension); says plainly when unknown |
| seasonal_calendar | string | What the plant shows through the year in southern Arizona: leaves, flowers, fruit/seed, dormancy |
| life_cycle | string | Growth form and rate, perennial/annual, pollinators, reproduction and seed spread, lifespan, mature size |
| uses_human | string | Historical and current human uses, with safety caveats |
| uses_wildlife | string | What animals eat or use it, and how |
| history | string | Naming, cultural and Indigenous history, origin and introduction |
| fun_facts | string[] | 1-3 short facts |
| daily_facts | string[] | 2-3 quirky "Did you know?" facts for the random Fact of the Day card ("Another fact" button), each 140 characters or less, drawn only from sourced content already in the entry. In CSV: joined by ` \| ` |
| description | string | 2-4 plain sentences |
| locations | {lat,lon,accuracy,date,note,pathName,pathName_note}[] | One per distinct plant; lat/lon decimal degrees (WGS84) from photo GPS, averaged over a burst. In CSV: `lat,lon (accuracy, date, note)` |
| photos | {file,caption}[] | file = filename in photos/ (`<slug>_<n>_<shot>.jpg`); caption = short plain label. In CSV: `file (caption)` |
| sources | {title,url}[] | References every fact came from |

| category | string | One of: cactus/succulent, tree, shrub, wildflower/ornamental, grass |
| life_cycle_type | string | Perennial/annual plus evergreen/deciduous, in plain words |
| summary | string | 1-2 warm sentences for the list/card view |
| caution | string | One short safety line built from safety_notes/toxicity fields (DANGER/CAUTION prefixes highlighted) |
| look_closer | {months:int[1-12],prompt}[] | Seasonal "what to notice now and why" prompts, based only on sourced seasonal_calendar/wildlife facts. In CSV: `[months] prompt` joined by ` \| ` |

locations[].pathName is the nearest named road from OpenStreetMap Nominatim reverse geocoding (not field-checked; null if none found). pathName_note explains the source.

## Mapping to App Product Lead (camelCase) names

| App Product Lead name | Our field |
|---|---|
| id | id |
| commonName | common_name |
| scientificName | scientific_name |
| family | family |
| category | category |
| lifeCycle | life_cycle_type |
| native vs. planted | native_status |
| summary | summary |
| description | description |
| lifeCycleDetail | life_cycle |
| usesAndEdibility | uses_human + edibility_people + toxicity_people + toxicity_dogs |
| localHistory | history |
| wildlife | uses_wildlife (and wildlife_value, short version) |
| bloomSeason | bloom_season |
| caution | caution |
| photos[] {file, caption} | photos[] {file, caption} |
| locations[] {lat, lng, pathName, note} | locations[] {lat, lon, pathName, note} (lon becomes lng) |
| lookCloser[] {months, prompt} | look_closer[] {months, prompt} |

Fields with no camelCase counterpart yet: other_names, id_confidence, id_notes, care_notes, safety_notes, fun_facts, daily_facts, invasive_notes, seasonal_calendar, sources.

Every fact traces to a URL in `sources`. Do not add facts without a source.

## Optional search fields

These are not in the draft catalog yet. Leave them out until the curator writes them. Do not invent tags.

| Field | Type | Meaning |
|---|---|---|
| search_tags | {label, kind, terms}[] | Optional, per plant. `kind` is `"are"` (what the plant is, such as "purple flowers") or `"attract"` (what it draws in, such as "hummingbirds"). `terms` are extra search words for that tag. `label` is the line shown on a match ("Matches: purple flowers"). |
| search_examples.json | string[] | Example chips shown when a search matches nothing. The file is an empty array until real examples are chosen. |

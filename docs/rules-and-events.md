# Rules and events

How signals become events, and how to add an influence, a fact or a school.

## The chain

```
influence (ISignalProvider) ─► signals ─► observatory rules ─► FACTS
                                    └───► school rules ──────► READINGS (on body nodes, with a valence)
                                                ▲
                                   facts ───────┘ (a school rule can read a fact)
```

One engine (`Dendera.Core/Events/EventEngine.cs`, `EventSession`) runs every rule along a window of frames. Where a rule
holds it opens an interval; intervals of the same rule and subjects close enough merge into one event; the event's
peaks are its moments of exactness. The same engine runs over a person's whole life (90 years, two-day step) to count
how often each event happens to them (`FrequencyService` → "una volta nella vita", "ogni 12 anni").

## A rule

Rules live in `src/backend/rules/` — `observatory.json` for facts, one file per school — and have no text. Texts are
in `<file>.it.json` (`rule.<owner>.<id>.name|title|why|detail`). Example (a school rule):

```jsonc
{
  "id": "full-moon",
  "reads": { "kind": "lunar-phase", "tags": { "phase": ["full"] }, "minIntensity": 0.5 },
  //  or   { "fact": "full-moon" }                         a fact of the observatory
  //  or   { "cluster": { "fact": "station", "minCount": 3, "withinDays": 3, "distinct": "body" } }   observatory only
  "event": { "merge": "passes", "subjects": ["body"], "peaks": "exact", "peakMin": 0.9 },   // all optional
  "lands": {                                                 // school rules only
    "zones": ["sleep", "lymph"], "zonesFrom": ["natalPoint"], // fixed nodes, or tag values through "correspondences"
    "valence": "fluid",                                       // tension | support | fluid | mixed | neutral | "tag:quality"
    "quality": "inward", "weight": 0.8,
    "weightByTag": { "transitBody": { "sun": 1, "pluto": 0.33, "*": 0.5 } }
  },
  "source": "Culpeper, Astrological Judgement of Diseases",
  "everyDays": 29.53                                          // known period, for things too fast for the life scan
}
```

- **merge**: `"frames"` (consecutive frames), `"passes"` (gaps shorter than the body's retrograde loop: the three passes
  of a transit are one event; default for transits, stations, retrogrades and sky aspects) or a number of days.
- **subjects**: the tags that identify the event (default: the signal key, plus the `zonesFrom` tag values).
- **peaks**: `"exact"` takes the minima of the orb (default for aspects and fixed stars), otherwise the prominent
  maxima of intensity at or above `peakMin`.

Every rule needs a `name` that reads as cause → effect, a `why` paragraph in plain words that reaches the root of the
why ("la Luna si tira il mare, e tu sei fatto d'acqua"), and a `source`. `ContentTests` fails on a missing text, a
short why, an unknown body node, a fact nobody produces, or a kind no required influence emits.

## A school

```jsonc
{
  "id": "…", "version": "2.0.0", "icon": "school-…",
  "lineage": "western-astrology", "parents": [],          // Dendera.Core/Rules/Lineages.cs
  "requires": ["ephemeris"],                               // influence ids
  "references": ["…"],
  "correspondences": { "saturn": ["skeleton", "knees"] },  // symbol → body nodes, used by zonesFrom
  "relations": [ { "id": "choleric-liver", "from": "choleric", "to": "liver", "kind": "seat" } ],
  "rules": [ … ]
}
```

Its texts (`<id>.it.json`): `school.<id>.name|tradition|description`, every rule's texts, `relation.<id>.<relationId>`.
Relations between body nodes belong to schools (Fegato ↔ collera is Chinese medicine); the hierarchy of nodes
(system → organ → part) belongs to the vocabulary (`BodyZones.Parent`).

## An influence

1. Write an `ISignalProvider` (pure in `Dendera.Core/Signals`, impure in `Dendera.Sources`), with its `InfluenceInfo`
   and its `Coverage` (the dates it can answer for).
2. Register it in `Dendera.Api/Program.cs` and in `tests/Dendera.Core.Tests/Influences.cs`.
3. Texts: `locales/it/influences.json` (`influence.<id>.name|description`, `kindinfo.<kind>`), `locales/it/lexicon.json`
   (`kind.<kind>`), `locales/it/app.json` (`signal.<kind>`, the label template over its tags).
4. A visual for each kind in `src/frontend/src/app/core/visuals.ts` (lane, colour, icon, 3D primitive);
   `FrontendContractTests` fails otherwise. New Material Symbols go in `src/index.html` (`icon_names`, sorted).
5. If it is computed and slow-moving, add it to the life scan (`FrequencyService.ScanSources`).

## The journal's verdict

Readings that touch today or later are stored the first time they are computed (`ReadingSnapshot`). `TrackRecord`
compares the journal metrics on the days inside a rule's readings, counting only readings registered before the
day, with the other days: permutation test, Benjamini–Hochberg across rules and metrics. The encyclopedia and the
journal show each school's record.

## The narrator

`NarratorService` sends an OpenAI-compatible chat completion with the prompts in `src/backend/prompts/<lang>/` and a
payload of computed events (no name, birth date or place). It must answer JSON with paragraphs citing event ids;
paragraphs citing anything else are dropped. Glances are written automatically for a few days around today
(`NarratorScheduler`), on demand for any other date; event descriptions on demand. Everything is cached per payload.

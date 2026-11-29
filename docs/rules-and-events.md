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
4. A visual for each kind in `src/frontend/src/app/core/visuals.ts` (lane, colour, 3D layer, observatory section, instrument);
   `FrontendContractTests` fails otherwise. New Material Symbols go in `src/index.html` (`icon_names`, sorted).
5. If it is computed and slow-moving, add it to the life scan (`FrequencyService.ScanSources`).

## The journal's verdict

Readings that touch today or later are stored the first time they are computed (`ReadingSnapshot`); the same reading computed
again widens its row and keeps its first date. `Correspondences` compares the journal days inside an exposure with the others,
with a delay of 0–2 days. Predictions (a rule → the vocabulary codes on its nodes, only days after it was registered) and
explorations (a fact, by rule and by rule and subject → every code) are corrected separately. A school's score is the prudent
(Wilson) share of its tension/support readings that went the way they said. Levels: Indizio, Corrispondenza, Solida.

Adding something to the journal's vocabulary: a line in `src/backend/journal/parameters.json` (code, group, scale, body node,
worse, absentWhenSilent, confounder) and its name in `locales/it/journal.json`. Both are validated at startup.

## The narrator

`LlmClient` sends an OpenAI-compatible chat completion; the prompts are in `src/backend/prompts/<lang>/`, one per kind of document
(day, week, month, year, chapter, self, story, event, suggestions) plus `journal.md` for the reader. The model must cite the event
keys it was given: anything else is dropped, and an answer with nothing left is retried once, then refused. Texts are append-only
versions; `NarratorScheduler` writes only documents that do not exist yet. `GlanceDiff` says why a text is out of date.

## The 3D and the observatory

Every kind declares in `visuals.ts` its timeline lane, its 3D layer (`sky`, a key of `components/sky/layer.ts`), its observatory
section and its drawing (`core/instruments.ts`). `FrontendContractTests` checks all four.

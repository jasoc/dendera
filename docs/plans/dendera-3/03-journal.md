# Step 3 — Journal in plain language (storage, extraction, plain page, mock data)

Needs step 1 (`NarratorService`, `Dendera.Api.Tests`). The record page and the statistics are step 9.

## A — vocabulary

`src/backend/journal/parameters.json` (add to `Dendera.Api.csproj` copied files like `rules`), texts in
`src/backend/locales/it/journal.json` (`param.<code>.name`, `param.<code>.hint`, `param.group.<group>`, `param.scale.<code>.<0..4>` only where the
generic words do not fit; generic: `param.level.0..4` = "no, un po', medio, forte, fortissimo").
Core: `Dendera.Core/Journal/Parameters.cs`: `record Parameter(string Code, string Group, string Scale, string? Node, bool? HigherIsWorse, bool AbsentWhenSilent, bool Confounder)`
and a loader that validates: unique code, known scale, node in `BodyZones.All`.

Scales: `presence` (0/1), `level` (0–4), `minutes`, `hours`, `count`. `worse`: `+` higher is worse, `-` higher is better, `0` neutral.
`silent` = "absent when silent": if the day has a text of ≥ 12 words and the parameter is not named, it counts as 0, source `implied`.

| group | code | scale | node | worse | silent |
|---|---|---|---|---|---|
| sleep | sleep-quality | level | sleep | - | |
| sleep | sleep-hours | hours | sleep | - | |
| sleep | sleep-latency | minutes | sleep | + | |
| sleep | awakenings | count | sleep | + | |
| sleep | insomnia | presence | sleep | + | yes |
| sleep | dreams-vivid | presence | imagination | 0 | yes |
| sleep | nightmares | presence | fright | + | yes |
| energy | energy | level | vitality | - | |
| energy | fatigue | level | vitality | + | yes |
| energy | restlessness | level | nervous-system | + | |
| energy | heaviness | level | lymph | + | yes |
| mood | mood | level | mood | - | |
| mood | joy | level | joy | - | |
| mood | sadness | level | grief | + | |
| mood | anger | level | anger | + | yes |
| mood | irritability | level | choleric | + | |
| mood | anxiety | level | fear | + | |
| mood | worry | level | worry | + | |
| mood | calm | level | phlegmatic | - | |
| mood | crying | presence | grief | + | yes |
| mood | euphoria | presence | joy | 0 | yes |
| mood | stress | level | nervous-system | + | |
| mind | focus | level | reason | - | |
| mind | confusion | level | reason | + | |
| mind | memory | level | memory | - | |
| mind | motivation | level | vitality | - | |
| mind | creativity | level | imagination | - | |
| mind | rumination | level | pensiveness | + | |
| mind | intuition | presence | imagination | 0 | yes |
| pain | headache | level | head | + | yes |
| pain | migraine | presence | head | + | yes |
| pain | eye-strain | level | eyes | + | yes |
| pain | ear-ringing | presence | ears | + | yes |
| pain | neck-pain | level | throat | + | yes |
| pain | shoulder-pain | level | shoulders | + | yes |
| pain | back-pain | level | skeleton | + | yes |
| pain | joint-pain | level | skeleton | + | yes |
| pain | knee-pain | level | knees | + | yes |
| pain | muscle-pain | level | muscles | + | yes |
| pain | cramps | presence | muscles | + | yes |
| pain | tooth-pain | presence | mouth | + | yes |
| pain | foot-pain | level | feet | + | yes |
| gut | digestion | level | digestion | - | |
| gut | nausea | presence | stomach | + | yes |
| gut | acidity | level | stomach | + | yes |
| gut | bloating | level | gut | + | yes |
| gut | diarrhea | presence | gut | + | yes |
| gut | constipation | presence | gut | + | yes |
| gut | appetite | level | stomach | 0 | |
| breath | congestion | level | nose | + | yes |
| breath | sore-throat | level | throat | + | yes |
| breath | cough | level | lungs | + | yes |
| breath | allergy | level | nose | + | yes |
| heart | palpitations | presence | heart | + | yes |
| heart | dizziness | presence | circulation | + | yes |
| skin | skin-irritation | level | skin | + | yes |
| fluids | swelling | level | fluids | + | yes |
| fluids | thirst | level | kidneys | 0 | |
| fluids | feeling-cold | presence | yang | + | yes |
| fluids | feeling-hot | presence | yin | + | yes |
| body | body-comfort | level | vitality | - | |
| body | head-comfort | level | head | - | |
| cycle | menstruation | presence | pelvis | 0 | yes |
| cycle | menstrual-pain | level | pelvis | + | yes |
| desire | libido | level | pelvis | 0 | |
| social | sociability | level | mood | - | |
| social | conflict | presence | anger | + | yes |
| social | loneliness | level | grief | + | |
| work | productivity | level | reason | - | |
| event | illness | presence | vitality | + | yes |
| event | accident | presence | muscles | + | yes |
| confounder | alcohol | level | | 0 | yes |
| confounder | coffee | count | | 0 | |
| confounder | heavy-meal | presence | | 0 | yes |
| confounder | training | minutes | | 0 | |
| confounder | travel | presence | | 0 | yes |
| confounder | late-night | presence | | 0 | yes |
| confounder | medicine | presence | | 0 | yes |
| confounder | deadline | presence | | 0 | yes |

`cycle` is offered only when the profile's sex is `female` or `intersex`.

## B — tables (flattened into `Initial`)

```
JournalDay          keep Id, ProfileId, Date, IllnessOnset, UpdatedAt; drop the 8 metrics and Notes
JournalText         Id, ProfileId, Date, At TimeOnly?, Text (8000), Source (user | mock), CreatedAt, UpdatedAt, ExtractedAt?, ExtractError?
JournalObservation  Id, ProfileId, Date, TextId? (FK, set null on delete), Code (40), Value double, Onset TimeOnly?, Quote (300)?,
                    Confidence double, Source (llm | user | chip | implied | mock), Status (proposed | edited | rejected),
                    ExtractorVersion (20), CreatedAt; index (ProfileId, Date), (ProfileId, Code)
JournalCustom       Id, ProfileId, Code (custom-…), Name, Scale, CreatedAt    (personal parameters accepted from "altro")
```

`IllnessOnset` stays: `DecumbitureProvider` uses it. Add now also the table of step 9, so it needs no schema change:
`JournalPrediction: Id, ProfileId, CorrespondenceId, EventKey, Code, From, To, Level, CreatedAt, FirstShownAt?, Outcome?, Mock`, unique
(ProfileId, CorrespondenceId, EventKey). Then flatten (`00-read-first.md`, rule 10) and ask Paride to rebuild the DB, **for the last time**:
from here on real pages exist. Run the mock data (part E) after that.
Several observations of one code in a day: the day's value is the maximum for `worse = +`, the mean otherwise; user and chip
values win over llm, llm over implied.

`JournalDto` disappears. `TrackRecord` keeps working until step 9: build `JournalEntry` from 8 codes, value + 1 (energy←energy, mood←mood,
sleep←sleep-quality, focus←focus, stress←stress, gut←digestion, head←head-comfort, body←body-comfort).
Timeline row: `JournalDay` model becomes `{ date, tone: −1..1|null, codes: string[] }` where tone = mean over the day's non-confounder
observations of (worse `+`: −v, `-`: v centred on 2) scaled to ±1; colour by tone in `timeline.ts` (replace `d.mood ?? d.energy`).

## C — extraction

`Services/JournalReader.cs`. After a text is saved the HTTP call returns at once; the reading runs in a
`Channel`-based `BackgroundService` (one at a time). The page polls `GET …/journal/{date}` every 2 s while `reading: true`.

- Consent: setting `journal.llm` (`"1"`). Without it, or with the narrator off, nothing is sent; the page offers chips only.
- It uses the narrator's endpoint, model and key, counts in the monthly cap, goes through one shared private method for the HTTP
  call (extract `CallAsync` from `NarratorService` to `LlmClient`, used by both).
- **Blind**: the request contains the text, the local date, and the vocabulary (code, name, scale, hint). No events, readings, birth
  data, other days. A test asserts that the request body holds none of `transit`, `saturn`, rule names, the profile's name.
- Prompt `prompts/it/journal.md`:

```
Leggi una pagina di diario e trasformala in parametri. Non interpretare, non consolare, non dedurre cause.
Usa solo i codici dell'elenco. Per ogni cosa che la persona dice DI SÉ in QUESTO giorno scrivi un'osservazione:
- code: un codice dell'elenco
- value: nella scala del codice (presence 0/1; level 0–4: 0 no, 1 un po', 2 medio, 3 forte, 4 fortissimo; minutes, hours, count numeri)
- quote: le parole esatte del testo da cui viene, copiate, massimo 15 parole
- onset: "HH:MM" solo se l'ora è scritta
- confidence: 0–1
Se la persona nega ("niente mal di testa") scrivi value 0. Se una cosa riguarda altri, ieri o il futuro, non scriverla.
Se non sei sicuro del codice non scrivere niente. Le cose ricorrenti senza codice vanno in "other": [{"name": "…", "quote": "…"}].
Rispondi SOLO con JSON: {"observations": [...], "other": [...]}
Codici: {vocabulary}
Data: {date}
Testo: {text}
```

- Core, pure: `JournalExtraction.Validate(json, text, parameters)`: drop unknown code, value out of scale (level clamped only if
  within 0.5), quote not contained in the text (compare with collapsed whitespace, case-insensitive), confidence < 0.4,
  duplicates (keep the highest confidence). Then `Implied(text, observations, parameters)`.
- Re-reading the same text replaces only rows with source `llm`/`implied` and status `proposed`; `edited` and `rejected` rows stay and block the
  same code from coming back.

## D — API and page

| Call | |
|---|---|
| `GET /profiles/{id}/journal/days?from&to` | light list for calendar and timeline: date, tone, up to 3 codes, words, mock |
| `GET /profiles/{id}/journal/{date}` | texts, observations (name, group, value, label, quote, source, status), chips, reading flag, facts of the day (from `/timeline`, tier ≤ 3) |
| `POST /profiles/{id}/journal/{date}/texts` `{text, at}` · `PUT/DELETE …/texts/{id}` | |
| `PUT …/journal/{date}/observations/{code}` `{value}` / `{rejected:true}` | user or chip |
| `POST …/texts/{id}/read` | read again |
| `PUT …/journal/{date}/onset` `{time}` | illness onset |
| `GET/PUT /settings/journal` | consent |
| `GET /journal/parameters` | vocabulary, localized |

**Chips**: the 6 codes this person reported most in the last 60 days with value > 0 (non confounder), padded from
`headache, sleep-quality, energy, mood, anxiety, digestion`.

Page `/diario` (`pages/journal.ts`, rewritten; split into `components/journal/day-page.ts`, `journal-calendar.ts`, `parameter-chip.ts`):

- left: date with ‹ ›, the text box (grows, autosave 1.5 s after the last key and on blur, "Salvato"), past entries of the day,
  quotes underlined with the parameter's colour; chips "mal di testa? no · un po' · forte"; parameters grouped, each editable with a
  0–4 stepper and "non è vero" (reject); illness onset under "Altro"; the day's facts, closed.
- right (below on a phone): month calendar, cells coloured by tone, up to 3 glyphs of the parameters' groups, a dot when there is text.
  Click → that day. Parameter group glyphs: add `journal:<group>` to `core/glyphs.ts` (17 simple icons, one per group of the table in the same enamel style, using
  the pieces of `icon-paint.ts`).
- Consent box the first time: what is sent, to which endpoint, and that the sky is not sent.
- Empty state: one example sentence.

Texts under `journal.*` in `it.json`. Delete the old keys no longer used.

## E — mock data (development only; Paride asked for it to judge the UI)

It is Paride's **test** DB; still, everything mock is marked and removable. Only when `app.Environment.IsDevelopment()`:
`POST /api/dev/mock?profile=1&days=500&what=journal,narrations,suggestions` and `DELETE /api/dev/mock?profile=1`.
File `Dendera.Api/Dev/MockData.cs`. Seed 2026, deterministic, **no LLM call**, idempotent (deletes the mock first).
Never touch a date that has a user text. `narrations` is built in step 6, `suggestions` in step 9: leave the hooks.

`journal`:

1. Real facts for the last `days` days with `TimelineService` (chunks of 60 days, step 3 h; weather comes from the archive: the first
   run may take minutes; log progress).
2. 85 % of the days get a page; 10 % have a confounder; 8 % have two entries; 5 % only chips.
3. Planted effects (probability of the symptom on days in the fact / other days):

| Fact (rule[:subject]) | Parameter | in | out | aim |
|---|---|---|---|---|
| pressure-swing | headache (2–4) | 0.75 | 0.10 | Solida |
| full-moon, the night of the peak ± 1 day | insomnia, sleep-hours −1.5 | 0.65 | 0.12 | Corrispondenza |
| geomagnetic-storm | anxiety (2–4) | 0.55 | 0.15 | Corrispondenza |
| humid-air | heaviness | 0.6 | 0.2 | Corrispondenza |
| retrograde:saturn | headache +1 | 0.45 | 0.18 | Indizio (2 episodes in 500 days) |
| retrograde:mercury | confusion | 0.5 | 0.2 | Indizio or Corrispondenza |
| transit of mars (any) | anger | 0.5 | 0.15 | Corrispondenza |
| none | knee-pain 5 %, joy 25 %, productivity random | | | noise, must **not** appear |

4. Text from Italian templates: at least 6 sentences per parameter ("Mi sono svegliato con la testa che pulsava."), joined with
   neutral ones; observations get the sentence as quote, source `mock`, status `proposed`, confidence 0.9.
   Use neutral Italian that fits any gender where possible ("notte pesante", "poca voglia di parlare").
5. Predictions: the readings of those windows as `ReadingSnapshot` with `CreatedAt = Start − 1 day` and `RuleVersion` ending `+mock`.
6. Delete removes: texts `mock`, observations `mock`, days left empty, snapshots `+mock`, narrations with trigger `mock`, mock suggestions.

UI: when mock data exists (`GET /api/dev/mock` → counts; 404 in production) a thin banner "Dati di prova nel diario · Elimina" on /diario.

**Run it on Paride's rebuilt DB at the end of the step** (the profile must exist again) and say so.

## Tests

Vocabulary valid and every text present; validation drops each bad case; implied only for `silent` codes and ≥ 12 words; user edit
survives a re-reading; blind request; two observations of one day combine; mock is deterministic,
marks everything, and delete leaves zero mock rows and all user rows.

## Acceptance

Write a page with a fake model answer (test) and by hand without narrator (chips); edit and reject a parameter; move between days;
500 mock days fill the calendar; `DELETE /api/dev/mock` empties it; timeline's journal row is coloured.

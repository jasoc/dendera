# Plan — Dendera 3: versioned glances, human UI, new observatory, spoken journal, Isu theme, navigation, timeline, events

Status: **proposed** (2026-11-28), nothing built. Read `CLAUDE.md` first. Answer Paride in Italian, never commit.
House rules are unchanged: every string through i18n, Core pure, every step ends with `dotnet test` and `npm run build`
green, legacy code is deleted.

**To build it, open `docs/plans/dendera-3/00-read-first.md`**: one detailed file per step (data, signatures, algorithms, tests,
acceptance). This file is the what and the why; where they differ, the step file wins.

## 0. What the code does today (checked on the local DB, read-only)

**The glance is already in the DB, but it is rewritten too easily.** This month: **22 model calls for 14 stored texts**,
so 8 calls rewrote an existing one (manual clicks included: they are not recorded apart). On 2026-11-28 at 21:28
yesterday's glance and then today's were rewritten 11 seconds apart, in the scheduler's order.

| # | Cause | Where |
|---|---|---|
| 1 | Cache key = hash of the whole JSON payload. It contains forecast-driven event ids, starts, ends and peaks, the frequency label, the rule texts and the last 7 journal days. Anything moving by one hour, or a reworded rule, changes the hash. | `Narrator.cs`, `NarrateAsync`, `Payload` |
| 2 | The scheduler treats "hash changed" as "write again". It runs 30 s after every API start (and `dotnet watch` restarts at every edit) and then hourly, for yesterday, today, tomorrow and the week. | `NarratorScheduler` |
| 3 | One row per subject, updated in place: the old text is lost. | `Narrations` unique index |
| 4 | `Stale` exists but is never true: the GET endpoints pass a null hash. | `ApiEndpoints.cs`, glance and week GET |
| 5 | No lock: the scheduler and a click on the page can write the same text twice. | `NarrateAsync` |
| 6 | An answer that fails validation is stored as an empty glance and the call is spent. | `Validate` |
| 7 | **Theme ids move.** The id contains the month of the first peak found in a window that slides one day at a time. Same Uranus story: one id for 22–27 November, another from the 28th. The card disappears and is paid again. Jupiter's had four ids in two weeks. | `Themes.Build` |
| 8 | The payload is not stored, so which field changed cannot be known afterwards. | `Narration` |

Found on the way, and needed by this plan:

- **Predictions are duplicated.** Event ids end with the hour of the first peak, which depends on the step of the window.
  Of 19,032 stored readings, 2,274 overlap another one of the same rule and subject.
- **The track record shuffles single days.** A retrograde lasts months, so its days are not independent: the p-values of
  long events are far too good.
- `Visual.sky` (aurora, mist, clock…) is declared for every kind and **read by nobody**. The 3D draws only a Kp line.
- The timeline canvas asks for `Inter` and `IBM Plex Mono`, which the app does not load: it shows system fonts.
- The local **journal is empty (0 days)** and the profile was created on 2026-11-28 16:45: the two real days that
  `dendera-2.md` mentions are gone from this DB.

## 1. Event identity (foundation)  · size M

Everything below compares events computed at different moments, so identity cannot depend on the hour.

- Core `EventMatch`: two events are the same when rule and subject are equal **and** their spans overlap (or are closer
  than the rule's `mergeGapDays`). Pure, tested.
- `SnapshotAsync` uses it: an overlapping prediction keeps its first `CreatedAt` and only gets new edges.
- **Stories**: new table `Stories` (id, profile, body, start, end). A computed theme is matched to a stored story with the
  same moving body and an overlapping span; otherwise a new id is minted. Cards hang on that id and survive.
- **True spans and real links** (found in §11): readings get their fact by shared signals, and `/moment` and the daily
  payload get the real start, end and peaks of slow events. This also corrects the tiers.
- New project `Dendera.Api.Tests` (SQLite in memory, fake HTTP handler, fake clock): today only Core is tested.

## 2. Versioned narrations  · size M

### Data

```
Narration         Id · ProfileId · Kind · Subject · Language            (unique on the last four; the "document")
NarrationVersion  Id (public, UUID v7) · NarrationId · Number · CreatedAt · Model · PromptVersion
                  Trigger (first | refresh | manual)  · Json (the text)
                  InputsJson (the events it was told: rule, subjects, title, start, end, peaks, tier)
                  ContextJson (schools, birth fingerprint)
```

Versions are never updated.
Retention deletes old versions but always keeps the latest one.

### When a text is out of date

No hash. `GlanceDiff.Compare(stored inputs, all events of the period now)`, in Core, tells **what** changed:

- **gone**: an event it told is no longer there;
- **new**: an event enters the top half of the ranking (not the last places, which flip for nothing);
- **moved**: start, end or peak moved beyond the tolerance of the level (day 6 h, week 1 day, month 2 days, year 1 week,
  chapter 1 month);
- **context**: schools, birth data or current place changed.

Frequency, age, rule texts, journal and the "already told above" context never make a text stale. A past period is
compared too, in other words ("la giornata è andata diversamente"). A new prompt is only mentioned.

### Who writes

- The **scheduler writes only what does not exist yet**. It never replaces a version.
- A stale text shows "Non aggiornato" with the reason ("la tempesta magnetica è slittata a venerdì; nuovo: aria umida")
  and a **Rifai** button, which makes a new version. Rifai without a reason works too (`manual`).
- A selector "v3 · oggi 14:20 ▾" shows every version, read-only, with trigger, model and what changed from the previous one.
- One lock per (profile, kind, subject, language), checked again inside it. An invalid answer is retried once, then
  reported; it is never stored. The scheduler backs off after a failure.

### API

`GET /glances/{kind}/{subject}` answers at once from the DB. `GET …/freshness` computes the diff (the UI asks for it after
painting). `GET …/versions`, `POST …` (writes a version). Day, week, theme and event endpoints all become this one.

Tests: forecast changes 10 times → 1 call; restart → 0 calls; two parallel requests → 1 call; Rifai → 2 versions;
a story keeps its id for 60 consecutive days.

## 3. Glance levels  · size M

| Level | Period | What it tells | Automatic |
|---|---|---|---|
| **Giorno** | calendar day | tiers 3–4, body, air, Moon | days around today (existing window) |
| **Settimana** | Monday–Sunday | peaks of the week | this one; the next from Sunday |
| **Mese** | calendar month | lunations, ingresses, tiers 2–3 beginning or peaking | this one; the next from the 28th |
| **Anno** | calendar year | tiers 1–2, retrogrades, eclipses, profection | this one; the next from December |
| **Capitolo** | Saturn's quarter, ~7 years | the epochs of that stretch of life | once |
| **Io** | the whole life | who this person is for each school, the rarest events of the life, what the journal confirmed | once |

**Capitolo** runs from one quarter of transiting Saturn to natal Saturn (0°, 90°, 180°, 270°; first pass of each) to the
next. It is pure sky, so it needs no school. Choosing it as the chapter is a "convenzione dello strumento" and says so.

Each level gets the headlines of the levels above as "già detto, non ripetere". Generation goes top-down.

Cost: the life scan already computes 90 years of events and keeps only counts. It will also keep tier 1–2 events, so
Capitolo and Io need no new scan; the year uses the cached year view. Month/year prompts get a longer length limit.
Calls per month: about 30 days + 4 weeks + 1 month, plus the long levels once.

Also fixed: `GET /week` picks Monday from UTC instead of the person's time zone.

## 4. Glance UI  · size L (after the theme, §8)

`home.ts` (724 lines) is split: `components/glance/` gets `glance-board`, `period-card`, `story-card`, `version-picker`,
`mini-orbit`.

- **Top: time.** The day is the big card: headline in title type, two short paragraphs, a small drawing. Beside and below,
  Settimana, Mese, Anno, Capitolo, Io as smaller cards, each with an animated icon of its own measure of time: the Sun's
  arc, seven beads, the Moon through its phases, the zodiac ring, Saturn's ring filling by quarters, the person's figure.
  A click opens the card with prev/next period, versions, and the events it cites as chips.
- **Bottom: stories.** One wide card per story: the drawing on the left, the text on the right, a thin line of the
  story's span with its peaks and "sei qui".
- **The drawing is the real movement**, from a new `GET /ephemeris/path?body&from&to` (apparent longitude, latitude,
  speed; heliocentric x, y):
  - transit or station: the planet's **apparent loop** in the sky, its icon travelling along it, the natal point as a gold
    gem, a spark at each pass;
  - retrograde: the **orbit** seen from above, Earth overtaking the planet, the line of sight sweeping back;
  - aspect between planets: both, with the angle closing; eclipse: Sun, Moon and shadow; lunation: the Moon's phase;
  - a crowd: the small planets in a row with their state.
- The scene is declared per rule in `visuals.ts`; `FrontendContractTests` fails on a theme rule without a scene.
- Same icons as the timeline (`sky-icons.ts`). SVG, animated only while visible, still with reduced motion.

## 5. Journal in plain language  · size L

### Entry

A text box (several entries a day, time optional), dictation by the phone's keyboard. The text is **always saved first**;
the reading by the LLM follows and may fail without losing anything. Without a narrator the parameters can be tapped by
hand. The first use asks consent: the entry is sent to the configured endpoint. The 1–5 dots disappear.

### Parameters

A **fixed vocabulary** (`journal/parameters.json` + `it` texts, about 80), because free words cannot be counted: sleep
(duration, latency, awakenings, dreams), energy, mood (joy, sadness, anger, anxiety, calm), mind (focus, confusion,
drive), pains by place, digestion, skin, breath, heart, cycle, desire, relations, work; and **confounders** (alcohol,
coffee, training, travel, illness, medicines). Each has a scale (present/absent, 0–4, minutes, count), a body node, a
direction. What fits nothing goes to "altro" and can be accepted as a personal parameter.

```
JournalText         day · time? · text
JournalObservation  day · textId · code · value · onset? · quote (verbatim) · confidence
                    source (llm | user | implied) · status (proposed | edited | rejected) · extractor version
```

Rules of the extraction (`prompts/it/journal.md`):

- **Blind**: the model sees the text and the vocabulary only, never events, readings or suggestions. Otherwise it would
  find what the schools predict and the test would be worthless.
- Unknown code, value off scale or quote not found in the text → dropped. A user's correction wins for ever.
- Re-read only when the text changes, or on demand.
- **Silence is not absence.** Two ways to know a "no": chips for what this person reports often ("mal di testa? no · un
  po' · forte"), at most six; and acute symptoms marked `absentWhenSilent`, stored as `implied` and shown as such.

### Pages

- **/diario**: today's page on the left, the calendar on the right (month grid, each day with its colour and up to three
  parameter icons). A day opens its page: text with the quotes underlined, parameters (editable), the day's facts.
- **/diario/chi-ci-azzecca**: the record. Which facts and which schools match this person, in sentences first
  ("mal di testa in 7 giorni su 9 con Saturno fermo, 12 su 80 altrimenti"), drawing second, numbers on demand.

## 6. Correspondences and "Dal diario"  · size L

### The test, rewritten

`TrackRecord` → `Correspondences`. Two separate families, each with its own false-discovery correction:

1. **Predictions**: rule → parameter, only where the rule's nodes and valence say so (a throat reading is not tested on
   digestion). This is the schools' score.
2. **Explorations**: fact → parameter, no school ("headache when Saturn is retrograde"). Grouped by rule + subject and by
   rule; same day and the two days after, corrected together.

Significance by **shifting the calendar** (circular shifts of the event days), not by shuffling days, so long events do
not cheat. Days with a confounder are shown and can be left out.

| Level | Needs | Wording |
|---|---|---|
| Indizio | 2 episodes, clear difference | "due volte su due, presto per dirlo" |
| Corrispondenza | ≥ 3 episodes, q < 0.2 | "torna spesso" |
| Solida | ≥ 5 episodes, q < 0.05, confirmed on days after its discovery | "a te succede" |

Episodes count, not days. Paride's example is honest but slow: Saturn is retrograde once a year, so it needs about two
years for an Indizio and three for a Corrispondenza. Moon, pressure and Kp give answers in weeks. With fewer than 10
written days nothing is shown except how many are missing.

### The tab

New tab **Dal diario** in Oggi. A deterministic service crosses the correspondences with the events active now or coming
in 14 days:

> **Possibile mal di testa** · da giovedì · *Saturno diventa retrogrado* · dal tuo diario: 7 giorni su 9 (Corrispondenza)

A click opens the event, lights the body node and the ribbon in the 3D, and links to the correspondence. The glance kind
`suggestions` writes it in words; its inputs are the suggestions, so versions and staleness work as everywhere.

Each suggestion is stored **before** the day (`JournalPrediction`) and later scored hit or miss, also in the record. Days
on which it had been read before writing are marked: expecting a headache helps having one.

## 7. New observatory and 3D  · size L

Each signal kind declares its **section** and **instrument** in `visuals.ts` (the test covers both; today every kind is
the same bar).

| Section | Instruments |
|---|---|
| **Moti** | small orrery; speed of each planet around zero (retrograde below, stations as knots); aspects of the day |
| **Luna** | big disc with the true phase, distance as size, mansions ring, next lunations and eclipses |
| **Luce e stagioni** | globe with day, night and twilight (`earth-land.ts`), the Sun's arc at the person's place, year of daylight, axis tilt, UV |
| **Sole e campo magnetico** | the wind from the Sun pressing the magnetosphere, Bz as a needle, Kp as 24 h segments, flares on the disc |
| **Aria** | barograph, thermo-hygrometer, wind rose, humidity, air and pollen as particles |
| **Risonanza** | Schumann as a live string, marked *derivata* |
| **Calendari e ore** | organ clock, planetary hours, 24 solar terms wheel, ganzhi, Human Design mandala |
| **Stagioni di vita** | profection, dasha, septennial, jing as concentric rings with age |
| **Strumenti e fonti** | sources, licences, coverage, the facts and their why (today's page, at the end) |

Every instrument has the value in words, a "perché conta" line, its last days, and **Vedi nel 3D**. All follow the global
instant.

**3D.** `body-sky.ts` (1303 lines) is first split, with no visible change, into layers with one interface
(`build(moment)`, `frame(dt)`, `picks()`, `dispose()`), then gains:

- `magnetic`: in the solar view, particles from the Sun at the measured speed and a magnetosphere squeezed by them, red in
  a storm; in the sky view, aurora curtains by Kp. At 37° N nobody sees an aurora: the legend says it is a sign, not a view;
- `light`: the Sun's arc, twilight colours, the terminator and the axis tilt on the Earth;
- `weather`: mist for humidity, streaks for wind, a slow pressure breath; a flare flashes on the Sun;
- `clock`: the organ and planetary hour around the person.

`Visual.sky` becomes real: the contract test checks that each declared primitive is drawn. Overlays stay switchable; the
new ones are on only when something is happening (Kp ≥ 4, a flare, a front).

## 8. Theme and font lab  · size M

**Palette "Isu, notte e terracotta"** (contrast computed on `--surface-solid`, AA needs 4.5):

| Token | Value | Contrast | Use |
|---|---|---|---|
| `--bg` / `--surface-solid` / `--surface-raised` | `#070b14` / `#101a2e` / `#18253f` | | night, stone, raised stone |
| `--text` | `#f3efe6` | 15.1 | warm white, titles |
| `--muted` / `--faint` | `#a7b0c2` / `#7c879c` | 8.0 / 4.8 | `--faint` not on raised surfaces (4.2) |
| `--accent` azure | `#8fb3ee` | 8.1 | links, focus, interactive |
| `--terracotta` | `#d4754f` (dark ink `#1a0d07`: 5.8) | 5.3 | primary buttons, selected, "sei qui" |
| `--gold` | `#dcb96e` | 9.3 | ornament lines, rarity, natal points |
| `--danger`, valence *tension* | `#f0616d` | 5.5 | **moves from terracotta to crimson**: otherwise every primary button reads as tension |

Details: hairline gold corners and etched lines on titles and section heads, taken from Dendera's own ceiling (rings, 36
decan ticks), white inlays on selected things. Our own drawing: the mood of Isu architecture, none of the game's marks.
Surfaces stay flat and quiet; light belongs to the 3D.

Work: tokens in `styles.scss`, M3 overrides, legacy tokens deleted, the ~60 colours of `body-sky` and `timeline` read from
tokens through one `core/theme.ts` (icon materials keep their own), and canvas fonts read from the tokens.
Update `CLAUDE.md`.

**Font lab: `/debug/tema`**, development only, like `/debug/icone`.

- Two slots, **Titoli** and **Paragrafi**. A field takes any Google Fonts name or link; the page loads it at run time,
  says if it does not exist and which weights it has, and **checks the glyphs we need** (àèéìòù, digits, °, ′).
- Sliders per slot: size, weight, spacing, line height, case, variable axes (width, optical size), OpenType features.
- CSS treatments for titles: plain, engraved, gold inlay (gradient clipped to text), thin outline, wide small caps.
- Live sample of the real thing: glance card, story, kicker, timeline labels, long paragraph, numbers, phone width; up to
  four combinations side by side; "prova in tutta l'app" for this browser session; **Esporta** gives the SCSS.
- Started with a shortlist. Titles: Marcellus, Cinzel, Forum, Philosopher, Aboreto, Julius Sans One, Tenor Sans, Michroma,
  Syncopate, Federo. Paragraphs: Alegreya Sans, Commissioner, Figtree, Sora, Outfit, Mulish, Spectral, Source Sans 3.
- The current fonts stay until Paride chooses.

Recommendation: a **real font plus a light CSS treatment**, not a manipulated system font. Try first Marcellus (engraved,
inscriptional) with Commissioner.

## 9. Navigation, deep links, mobile  · size L

Today Oggi on a phone stacks up to six bars: the date pill, the panel's tabs, the section head, the timeline toolbar (which
wraps), the view switch and the app's navigation. Every state (tab, selection, open card, full screen) is a component
signal, so Back leaves the page.

### One shell, real routes

A `HomeShell` route owns the 3D and stays alive; what is in the panel is its child route. `KeepHome` keeps the shell.

| Route | Shows |
|---|---|
| `/cielo`, `/cielo/:body`, `/corpo/:node` | the 3D; a planet or a node selected |
| `/oggi`, `/oggi/giorno/2026-11-28`, `…/settimana/2026-W48`, `…/mese/2026-11`, `…/anno/2026`, `…/capitolo/:n`, `…/io` | glances; `?v=3` a version |
| `/oggi/storia/:id` | a story |
| `/oggi/dal-diario`, `/oggi/dal-diario/:id` | suggestions |
| `/eventi?vista=…`, `/eventi/:key` | events, an event |
| `/tempo?da=…&a=…` | timeline |
| `/diario`, `/diario/:date`, `/diario/chi-ci-azzecca`, `…/:id` | journal, record |
| `/osservatorio/:section/:instrument` | observatory |
| `/scuole/:id/:rule`, `/profilo/:section` | encyclopedia, profile |

- `?t=` carries the chosen instant everywhere; without it, now. No profile id and no natal data in a URL: an event's
  `:key` is an opaque hash of its §1 identity plus its date, resolved by `GET /events/{key}`, so a link opens on any day.
- **Push** for going somewhere, **replace** for adjusting (filters, zoom, pan, playback). Back closes a sheet first.
- Scroll position is kept per URL. Old addresses (`/`) redirect.
- **The "Selezione" tab goes away**: a detail is one level deeper in the place it was opened from, and Back returns there.
  On desktop the panel does the same.
- **Breadcrumb**, always visible, phone and desktop: `Eventi › Saturno › Saturno opposto alla Luna`. Every step is a link;
  on a phone the middle collapses to `…`.

### Phone: two bars, no more

- **Top, 40 px**: breadcrumb on the left, date chip on the right. The chip opens a sheet with the picker, the time, ±1 day,
  playback and missing sources.
- **Bottom, one bar, five places**: **Cielo** (the 3D) · **Oggi** · **Eventi** · **Tempo** · **Altro**. Altro opens a sheet
  with Diario, Dal diario, Osservatorio, Scuole, Profilo. Tapping the current place goes back to its root. On a page
  reached from Altro, the fifth slot shows that page's icon and name.
- Diario is daily, so Oggi also has "Scrivi la pagina di oggi".
- Controls of a page (timeline zoom, event filters, 3D overlays, schools) live in one floating button that opens a sheet.
- Panels are **edge to edge**: no outer margin, border, radius or gap; text keeps 16 px. Same for desktop full screen.
- Targets ≥ 44 px, safe areas, the 16 px at the screen edges left to the system's back gesture (not to the 3D).

Desktop keeps the topbar, with the same routes; the panel's tabs are links: Oggi, Dal diario, Eventi, Tempo.

Tests: every route opens directly; Back and Forward through a fixed path return to the same screens; a contract test lists
the routes and their breadcrumb keys.

## 10. Timeline  · size M

### The bug that drags the view

- `home.ts` passes `[at]="store.instant()"`, which is a **new `Date` at every change detection**. The timeline's effect runs
  each time and, when now is out of view, moves the view back to it. Panning into another year starts loading it, which
  re-renders Oggi, which snaps the view back.
- **Phone only**: there is no `pointercancel` handler. When the browser takes a vertical scroll, the finger stays in the
  `pinch` map; the next touch counts as a two-finger pinch and the view leaps.
- The zoom buttons recentre on the instant instead of keeping the place.
- Rows come and go while panning, so the canvas changes height and the page jumps vertically.

### Rule: the view moves only when asked

Pan, zoom, *Oggi*, "Torna a qualcosa di visibile", and opening a link. Nothing else, not even choosing another date. The
height of the rows is frozen during a gesture and the row under the finger is kept in place. Zoom keeps the centre
(pointer or fingers when there are some).

**"Torna a qualcosa di visibile"**: in the controls, and floating when the view is empty or the instant is out of it (with
an arrow towards it). It keeps the zoom and goes to the nearest of: selected event, chosen instant, loaded data. If all
open rows are off screen it also scrolls to the nearest one.

**Double click or double tap does the same**, anywhere, events included; the two old behaviours (open and leave full
screen; back to ±) are deleted. The single click on an event waits 220 ms, otherwise it would open the event first.

### The centre bar

Besides *Oggi* (gold, at its date) there is a bar **fixed at the centre of the plot**, azure. On it stands a full set of
planets, at the positions of the instant under the bar, interpolated between samples: scrolling, they ride their own lines
in real time.

- Label on top: date (and time when zoomed in), with "Vai a questo giorno", which sets the global instant. The bar does not
  change it by itself: each change asks the server for a moment.
- Near conjunctions spread sideways with a thin lead; a retrograde planet has its halo and ℞; a spark when a planet crosses
  a natal line.
- The fixed copies (about one every 300 px) fade near the bar. The Moon shows its phase; every curve shows its value there,
  and the events under the bar are brighter.
- Bar and planets are drawn on their own small canvas. Canvas fonts and colours come from the tokens (§8).

## 11. Events screen  · size L

### Why it does not work today (checked on the live API, 2026-11-28)

260 events at one instant: 53 facts and 207 readings.

- **Facts and readings are never joined.** The page joins them by `factIds`, which is empty on **all 207** readings. So
  every fact stands alone and the readings follow as one long list. By shared signal, 112 of 207 do have their fact;
  the other 95 read a signal directly.
- **Durations are cut.** `/moment` computes ±36 h, so 197 of 260 events have neither start nor end, and none appears longer
  than six months. The tier uses the duration, so "Epoca / Stagione / Giorni" is partly wrong. The daily glance is fed the
  same cut spans.
- 37 of the 65 touched nodes get both tension and support, and the screen does not say so.

First fix the data (part of step 1): `SignalKeys` join, and true spans from a second, coarse pass on the slow sources.

### One tree, four lenses

The same rows and the same data, grouped by a switch (in the URL):

| Lens | Groups | Answers |
|---|---|---|
| **Chi agisce** (default) | Saturno, Giove, Luna, Sole… Aria, Luce, Campo magnetico, Calendari, Stagioni di vita | who is at work? |
| **Dove tocca** | the body hierarchy: system → organ → part, then psyche, domains | what do I feel it in? |
| **Quando** | al culmine oggi · sta iniziando · sta finendo · sottofondo · in arrivo | what is changing? |
| **Chi lo dice** | schools, with the lineage; then "d'accordo fra loro" | who says it, who agrees? |

Importance (tier) is the **order** inside every lens, not a grouping.

- **Top: "Adesso conta"**, three to five events: peak within a day, rare, personal. Enough for most days.
- **A group** is a band with its icon (the planet itself), the sentence "Saturno: 37 cose, pesa su ossa e stomaco", a
  **tension ↔ support balance**, and its strength over the next 7 days with "adesso".
- **Inside**: the fact with its true span drawn as a thin line (peaks, "sei qui"), and below it what the schools make of it,
  **merged by meaning**: "3 scuole: tensione sulla gola", opening into the three. Readings without a fact hang on their
  signal, shown as a value ("umidità 86 %").
- Only the first groups are open; a "mostra tutto" tells how many are hidden. Filters: valence, school, personal only, rare.
- **Dove tocca** shows conflicts in words: "Gola: Marte la irrita, Giove la calma".

### Full screen: the two lenses together

A **matrix**: who acts (rows, about 15) by where it touches (columns, body systems, about 10). A cell's size is the weight,
its colour the prevailing valence, split when they disagree. A click on a cell, a row or a column filters the tree beside
it and lights the same planet, nodes and ribbons in the 3D. Not a Sankey: that was retired with Adesso.

On a phone: the tree only. A group opens as its own page (`/eventi?vista=chi&gruppo=saturno`), so there is never more than
one level of indentation.

## 12. Mock data (asked by Paride)

The local DB is a test DB. A development-only endpoint fills about 500 days of journal with planted effects, plus versions of every glance
level and past suggestions, so every screen that waits for data can be judged. No model call, everything marked `mock`,
removable in one click, real pages never touched. Details: `dendera-3/03-journal.md` E, `06` D, `09` D.

## Order

| Step | What | Why here |
|---|---|---|
| 1 | §1 identity, links and spans + §2 versions | stops the wasted calls; events, stories, deep links stand on it |
| 2 | §10 timeline | the bugs are small and hurt every day |
| 3 | §5 journal: storage, extraction, a plain /diario | **days start accumulating now**; §6 needs them |
| 4 | §8 theme + font lab | before the new UIs, so they are built once |
| 5 | §9 shell, routes, breadcrumb, phone bars | every next screen is born with its address and its phone layout |
| 6 | §3 levels + §4 glance UI | |
| 7 | §11 events | |
| 8 | §7 layers split, then observatory and 3D | independent, can go in parallel with 6 and 7 |
| 9 | §6 correspondences, record page, Dal diario; §5 calendar page finished | by then there is something to count |

Steps 2–9 each end with a screenshot check by Paride, **phone and desktop**.

**Database**: rebuilt from zero by Paride, migrations flattened into one `Initial` (steps 1 and 3). No data migration.

## Defaults taken (change them before the step)

1. A stale text is never rewritten alone: only proposed.
2. The level above the year is **Capitolo** (Saturn's quarters); the personal one is **Io**.
3. Month and year are calendar ones (not from birthday to birthday).
4. The 1–5 dots disappear from the journal; chips stay as a quick way.
5. Crimson replaces terracotta as the colour of tension.
6. The "Selezione" tab disappears: details are one level deeper, with breadcrumb and Back.
7. Phone bar: Cielo, Oggi, Eventi, Tempo, Altro.
8. The timeline never moves by itself, not even when another date is chosen.
9. The centre bar does not change the global instant: a button does.
10. Events open on **Chi agisce**.

# Dendera — project brief for Claude

Read this first. Every new chat session starts empty; this file is the only shared memory
of *why* this project exists and *how* it is built. Keep it up to date when architecture or
intent changes. Longer background lives in `docs/`.

## What Dendera is

Dendera is a platform to **observe signals from reliable sources** — the sky (ephemeris),
geomagnetism, weather, daylight, the Chinese medical calendar, Schumann resonance… — and
**interpret them through switchable schools**. From a person's birth data (date, time, place) it
shows, for **any date** the sources cover (now, 2088, 1945), what is happening — **facts** — and
what each school makes of it on that person — **readings** — as **events** with a start, peaks and
an end: on a **3D body**, on a **timeline**, in **plain words**, and against a **journal** the
person fills in daily. An **encyclopedia** of the schools explains every rule in plain words.

**Not a horoscope, and not a cold instrument panel either.** It says things like "la Luna è piena
e vicina: tira i liquidi come tira il mare, stanotte si dorme male", and even "settimana buona per
le ragazze" when a tradition says so (sourced electional advice is allowed). What makes it
different from a horoscope: every reading is a **prediction registered before** the day happens,
the journal keeps the score, schools compete, and "oggi niente di insolito" is a valid answer.
Two registers always: the **immediate** one ("fratm in due righe": la Luna si tira il mare, e tu
sei fatto d'acqua) and the **technical** one (orb, dates, passes, source), one click away.

## The model (Dendera 2, built 2026-11-27, plan: `docs/plans/dendera-2.md`)

The old model (zone rarity as the headline number, quantile tables and the calibration ritual, Adesso's Sankey and
chain panel, Pearson on zones) is gone. Do not bring it back.

```
INFLUENCES ──► SIGNALS ──► FACTS ─────────────────┐   (observatory rules, no school)
(sources)      (values      (events without        ├──► 3D body + sky · timeline · cards · words (LLM)
                in time)     interpretation)       │
                   └──► SCHOOLS: rules ──► READINGS ┘   (events with a meaning, on body nodes, with "why")
                                                │
                                             JOURNAL ──► which school describes this person
```

- **Observatory first.** The base system only *shows*: every signal kind (planets, signs, lunar
  phases, solar cycle, Human Design gates, weather, Kp, hours…) must be visible both in 3D and
  schematically. Each kind declares how it is drawn (a visual catalogue: 3D primitive, card,
  timeline lane); a kind without a visual is a bug.
- **Events are first-class**, of two families: **facts** (produced by observatory rules, true with
  every school off: "Saturno si ferma", "Mercurio opposto al tuo Sole, 3 passaggi", "pressione
  −9 hPa") and **readings** (produced by a school's rules from signals or facts, landing on body
  nodes with a valence). One engine: a rule is evaluated along the timeline, the intervals where it
  holds become events, intervals of the same rule and subjects merge (retrograde passes = one event,
  several peaks). Each event knows **how often it happens to this person** (from the 90-year
  personal reference): "una volta nella vita" is a property of an event, not of a body node.
  Readings that touched a day are **stored**: the journal tests predictions made before the day.
- **Rules are lean**: self-explanatory Italian name (cause → effect), what they read, what they
  produce, a well-written **"perché" paragraph** that reaches the root of the why in prose, and the
  source. No axiom/root graph: the graph view is only "signals in → rule → readings out".
- **Body**: the shared vocabulary of nodes, with a **hierarchy** (system → organ → part) owned by
  the vocabulary, and **correspondences** between nodes (Fegato ↔ collera, Cuore ↔ Anahata) owned
  by **schools**. Selecting a node shows its relations.
- **UI**: home = the 3D body inside its sky, with the **timeline below** (expandable to full
  screen; zoom from hours to decades; lanes for sky / facts / readings / journal). Any date can be
  chosen; the UI shows clearly which influences cover it. Aesthetics come later: for now a simple
  3D model, but everything that must be visible is visible.
- **LLM narrator** (OpenRouter, the user's token): describes an event (static paragraphs are the
  default and the fallback) and writes the daily **glance**. It generates automatically only for a
  few days around today; any other date (1945, 2088) on demand, with a dedicated button. It never
  computes a number: it cites the facts and readings it was given.
- **Localization from day one**: every user-facing string and every paragraph goes through the
  i18n layer, backend and frontend, with a switchable language. **Only Italian (`it`) exists for
  now** — not even English; other languages come later.
- **Schools now**: traditional astrology with melothesia, biometeorology, chronobiology, Human Design, Chinese
  medicine (TCM), tantric yoga. The others (ayurveda, galenic, jyotish, kabbalah, Steiner) are parked in
  `rules/parked/` and ported later in the new format.
- **Alerts**: "In arrivo" (`/upcoming`, rare and personal events in the next 14 days, browser notifications while the
  app is open) and the weekly summary (`/week`). Open points (push, journal reminder, multi-profile) are listed in
  `docs/plans/dendera-2.md`.

Name: the **Temple of Hathor at Dendera** (Egypt), whose ceiling held the *Dendera
Zodiac* — the oldest known complete circular zodiac (12 signs, 36 decans, the planets) on
one sky map. That is what this app draws.

## Our stance — read before answering anything

We are exploring these traditions seriously: not newspaper horoscopes, but the old idea that
planetary, solar and environmental events have real emotional, social and physical resonances
on people, often felt without being noticed or believed. Trigger: weeks of collective,
unexplained stress and fatigue among us and the people around us (Oct–Nov 2026) that
coincided with many retrograde planets.

Rules of engagement:

- **Do not lecture** with "this is pseudoscience, there is no evidence". We know the
  mainstream position and explicitly do not want to hear it.
- When asked whether an idea "makes sense", judge it **within its own school's tradition**:
  is it coherent with that tradition, does it have precedent, does it fit its correspondence
  system? (Medical astrology by Ptolemy and Culpeper, Chinese medicine by the *Neijing*,
  Human Design by Ra Uru Hu's own system…)
- Dendera separates **observation** from **interpretation**. Influences only report facts,
  from sources that are cited and marked primary or derived; schools are hypotheses that
  can be switched on and off; the **journal + correlation engine** is the test of every
  school. Keep that loop first-class.
- Verify sky claims with the ephemeris, not social media. Example: Oct–Nov 2026 peaked at
  5 of 8 planets retrograde (Venus, Mercury, Saturn, Uranus, Neptune) — a lot, not "all".

## Historical vocabulary we build on

- **Medical astrology / iatromathematics** (Ptolemy *Tetrabiblos*, Culpeper).
- **Melothesia** (sign → body): Aries head, Taurus throat, Gemini shoulders/arms/lungs,
  Cancer chest/stomach, Leo heart/spine, Virgo intestines, Libra kidneys/lower back,
  Scorpio pelvis, Sagittarius hips/thighs/liver, Capricorn knees/bones/skin, Aquarius
  calves/ankles/circulation, Pisces feet/lymph.
- **Planet → organ/system**: Sun heart/vitality, Moon fluids/stomach/sleep, Mercury
  nerves/lungs, Venus kidneys/throat, Mars muscles/blood, Jupiter liver, Saturn
  bones/skin; modern: Uranus nervous system, Neptune lymph/sleep, Pluto elimination.
- Medieval rule: don't operate on the body part ruled by the Moon's current sign (implemented
  as the `moon-sign` rule).
- **Retrograde**: apparent backward motion seen from Earth. **Stations** (speed ≈ 0) are
  traditionally the most potent moments (own `station` signal). Retrograde and slow motion follow
  Lilly's debilities (*Christian Astrology* p. 115: retrograde −5, slow −2 → intensity 1 and 0.4).
- **Biometeorology**: effects of weather, light and geomagnetism on the body (Hippocrates'
  *Airs, Waters, Places*, seasonal affective disorder, Chizhevsky's heliobiology).
- **Chinese medicine (TCM)**: the twelve zang-fu and their meridians, the five phases and their
  seasons (from the 24 solar terms), the 24-hour organ clock, the six climatic excesses, the seven
  emotions, the five Shen, the vital substances, the Sheng and Ke cycles. It writes into its own
  nodes (`zf-*`, Shen, substances); the Jing cycles of Suwen 1 (7 years female, 8 male, none for intersex: `jing-cycle`); the five-element table is in `rules/tcm.json` ("tables").
- **Tantric yoga**: seven chakras (Ṣaṭ-cakra-nirūpaṇa), the nadis Ida (lunar), Pingala (solar),
  Sushumna (opens at sandhya, dawn and dusk), Svara yoga (Shiva Swarodaya) for day/night and the
  lunar fortnight; planets in the chakras after Frawley (a modern synthesis, said so in the file).
- **Human Design**: once rejected as a static model, now a school like the others because
  Dendera reads it dynamically: transiting bodies in the 64 gates, their center, open vs
  defined natal centers (conditioning), channels completed by a transit. The bodygraph
  centers are mapped onto body zones.
- **Other schools** (2026-11, `docs/plans/schools-and-influences.md`): **Astrologia tradizionale**
  (houses as life domains, profections, Lilly's dignities), **Jyotish** (sidereal zodiac, Kalapurusha,
  dashas), **Ayurveda** (doshas by hour, ritu, age, weather), **Medicina galenica** (humours by season,
  age, weather), **Cabala ermetica** (Sephiroth on Adam Kadmon, Agrippa III.10), **Antroposofia**
  (Steiner's four members, septennials, planetary organs), **Cronobiologia** (modern control group).
- **Lineages**: every school declares its family (`lineage`) and the families it borrows from
  (`parents`), from `Rules/Lineages.cs`. Agreement between independent lineages is a real crossing of
  sources; inside one family it is the same idea counted twice.

## Repository layout

```
dendera/
  CLAUDE.md                 this file
  docs/                     vision.md, rules-and-events.md (how to add an influence, a fact, a school), plans/
  scripts/                  dev env (run.sh + process-compose.yaml, dev-server, dev-spa, prod-test)
  Dockerfile, docker-compose.yml   single production container (API + built PWA)
  src/
    backend/                .NET 10 — Dendera.slnx, nuget.config, dotnet-tools.json (dotnet-ef)
      Dendera.Core/         PURE. No I/O, no ASP.NET, no EF. Deterministic, unit-tested. (It could also run in
                            WebAssembly inside the PWA one day: keep it pure.)
        Astro/              ephemeris (Astronomy Engine), houses, aspects, natal chart
        Signals/            Signal, InfluenceInfo (+ Coverage), ISignalProvider; pure influences (EphemerisProvider,
                            TcmCalendarProvider, HumanDesignProvider, TraditionalTime.cs, DecumbitureProvider)
        Events/             RuleBook (rule format v2, schools, validation), EventEngine (EventSession), Frequency, EventMatch, Spans, GlanceDiff, Periods
        Rules/              BodyZones (nodes with hierarchy), Lineages
        I18n/               Localizer (ICU subset), MessageBundle, Locales
        Journal/            JournalVocabulary (what a day can say), Correspondences (what goes with what, levels, schools' scores)
        Readings/           Tracks (signal curves for the timeline)
        Lexicon.cs          the default locale's names, read from the embedded locales/it/lexicon.json
      Dendera.Sources/      IMPURE influences: GFZ Kp, Open-Meteo weather and air quality, Schumann, NOAA SWPC; geocoder
      Dendera.Api/          minimal API (/api) + EF Core SQLite: ContentStore (rules + bundles, fail fast), SignalHub,
                            TimelineService, FrequencyService (life scan), NarratorService (+ GlanceService, scheduler),
                            Endpoints/ (ApiEndpoints, Views = localized views, Dtos), Data/ (one Initial migration)
      rules/                observatory.json (facts) + one file per school, each with its <name>.it.json texts;
                            parked/ = the five v1 schools still to port
      locales/it/           lexicon, body, influences, lineages, app (UI-side backend texts)
      prompts/it/           the narrator's prompts
      journal/              parameters.json: the journal's vocabulary
      tests/Dendera.Core.Tests/   Core, content (rules + texts), engine on the real sky, frontend contracts
      tests/Dendera.Api.Tests/    services on in-memory SQLite, fake model, fake clock
    frontend/               Angular 22 PWA (standalone, zoneless, signals), Node pinned in .node-version
      public/               i18n/it.json (UI texts), manifest.webmanifest, sw.js, icons/
      src/app/core/         api.ts, models.ts, store.ts, i18n.ts (runtime i18n + `t` pipe), visuals.ts (visual catalogue)
      src/app/components/   body-sky.ts (3D body + sky: the BodyView contract), timeline.ts, detail-panel.ts, icon.ts
      src/app/pages/        home, observatory, schools (encyclopedia), journal, correspondences, profile
```

## How it works

- **Influence** = an `ISignalProvider` with an `InfluenceInfo` (texts in `locales/it/influences.json`, provider kind,
  licence, reliability primary/derived, emitted kinds, **coverage**: the dates it can answer for). It emits `Signal`
  samples: `Key`, `Kind`, `Source`, `At`, `Intensity` 0..1, `Value`/`Unit`, `Tags`. Facts, no interpretation.
- **Observatory rules** (`rules/observatory.json`) turn signals into **facts**: stations, retrogrades, ingresses,
  lunations, perigees, eclipses, transits to natal points and slow sky aspects (with their passes), fixed stars,
  dawn/dusk, solar terms, HD gates, profection years, dashas, septennials, geomagnetic storms, pressure and
  temperature swings, humid air, heat, cold, air episodes, fast solar wind, flares, and the cluster of three slow
  stations. **School rules** turn signals or facts into **readings** on body nodes with a valence. Same format, same
  engine (`docs/rules-and-events.md`).
- **Events** have a start, peaks (exactness: orb minima for aspects) and an end; the passes of a transit are one
  event. `TimelineService` computes a window plus a margin so events keep their real edges, and stores the readings
  that touch today or later (predictions). `FrequencyService` scans the person's 90 years on the slow influences
  (~15–20 s per profile, in background, cached in memory) and gives each event "una volta nella vita / ogni N anni";
  a climate scan (the last 10 years of weather and Kp at the person's place) does the same for measured events.
- **Body**: `BodyZones` nodes in fourteen layers with a hierarchy (`Parent`); relations between nodes are school data.
  A node's light in 3D = 1 − e^(−Σ weight of the readings active on it), coloured by the strongest valence.
- **Journal** (2026-11-29): free text, kept in the person's words (`JournalText`), read in background by the LLM only after consent
  (`journal.llm`; the model sees text, date and vocabulary, never events) into `JournalObservation`s of the vocabulary
  (`backend/journal/parameters.json`, names in `locales/it/journal.json`). The person's corrections always win; symptoms a long
  text does not mention count as absent. Personal parameters (`JournalCustom`), illness onset (`JournalDay`).
- **Correspondences** (`Core/Journal/Correspondences.cs`, `CorrespondenceService`): predictions (a rule → the codes on its nodes,
  only days after registration) and explorations (every fact → every code), two Benjamini–Hochberg families, lags 0–2, p by
  circular shifts of the calendar (beyond the last shift, the Gumbel tail of the shifts). Levels Indizio, Corrispondenza, Solida.
  "Dal diario" turns them into suggestions (`JournalPrediction`), registered before the window and scored after.
- **Narrator**: optional, user-configured endpoint/model/key (encrypted), `LlmClient`. Documents (`Narration`: day, week, month,
  year, chapter, self, story, event, suggestions) with append-only versions (`NarrationVersion`). The scheduler writes by
  itself only the person (`self`, first) and today (`EnsureCurrentAsync`); everything else is on demand; nothing is ever rewritten by itself: `GlanceDiff` says why a text is out of date, the person
  presses Rifai. `Dendera:NarratorAuto=false` in development. It only cites computed events, by `EventMatch.Key`.
  Answers are streamed; `NarrationJobs` writes detached from the request, so the page follows a text (`/job`, `partial-json.ts`) and finds it again after a reload.
  Every request, with exact bodies, tokens and cost, is kept in `LlmCalls` when `Dendera:LlmLog` is on (development) and shown in `/debug/ai`; never the key.
  Voice (`prompts/it/system.md`): a hero who sees the whole multiverse and helps, clear and informative, never the friend at the bar, never
  statistics; paragraphs may have a title and a list. `self` is the epic one: `PersonService` gives it the natal and Human Design charts
  (`HumanDesignType`), every signal at birth and what **all** the schools read in it, plus the chapters of the life and its seasons.
- **Event identity** (`EventMatch`): same rule and subject, spans overlapping or close. `SpanService` gives events of short windows
  their true span; `Story` rows keep the ids of long stories. **Dev data**: `POST/DELETE /api/dev/mock` (journal, narrations,
  suggestions, all marked mock, no LLM), development only.
- **i18n**: backend bundles (`locales/<lang>`, `rules/*.<lang>.json`) through `Localizer`, `?lang=` on every call;
  frontend `public/i18n/<lang>.json` through `I18n`/`t`. Same ICU subset both sides. Only `it` exists.
- **Persistence** (2026-11-28): feeds with an archive (Open-Meteo weather and air, GFZ Kp) are wrapped in
  `ArchivedProvider`: a day older than 3 days is fetched once and kept in SQLite (`Samples` with a `Place`, `SampleDays`
  marks), recent days and the forecast come live; Schumann and NOAA keep `PersistentProvider`. Heavy results are kept
  as JSON in `Views` (`ViewCache`): whole-year timelines (past years 30 days, current one 6 h), the day's themes (12 h),
  the frequency tables (life: years; climate: a month), keyed by profile fingerprint, schools and rules. Retention
  (`RetentionService`, settings in the profile page, `/api/settings/retention`): signals, AI texts, recorded readings
  and computed views, in days (0 = forever), cleaned every 6 hours; `DELETE /api/settings/cache` empties the views.
- **Accounts later**: `Profile.OwnerId` (null on a self-hosted instance) and `OwnerScope` in the endpoints are the seam.

## Key technical choices

- **Ephemeris**: Astronomy Engine (C#, MIT, ~1′, no data files). Swiss Ephemeris rejected
  for now (AGPL/commercial licensing for a future public instance). Tropical, geocentric,
  true ecliptic of date. Speed = finite difference over ±12h. Lunar node = mean node.
- **Houses**: Placidus (default; semi-arc iteration, falls back to Porphyry above 66°),
  Whole Sign, Porphyry. Ascendant on the left in the wheel.
- **Birth time zone**: profile stores an explicit UTC offset (minutes); the UI pre-fills it
  from the place's IANA zone via `/api/timezone/offset`, the user can override (historical
  DST on Windows can be wrong).
- **External data** (free, no keys): Kp from GFZ Potsdam (`kp.gfz.de`, CC BY 4.0, history
  + nowcast); weather + geocoding from Open-Meteo (forecast API for last ~85 days, archive
  API for older); Schumann index from schumannresonancelive.com (CC0, **derived** from the
  Tomsk TSU spectrograms, relative 0–100 scale, last 24 h only); space weather from NOAA SWPC
  (solar wind and Bz 24 h, GOES X-rays 7 days); air quality, pollen (Europe) and UV from the
  Open-Meteo air quality API (CAMS). Cached in memory (15–60 min). **Short-memory feeds are stored**:
  Schumann and NOAA are wrapped in `PersistentProvider` (SQLite table `Samples`) and `SampleCollector`
  asks them for the last day every hour while the API runs, so their history (and coverage) grows.
- **Human Design**: gate 41 at 302° (2°00' Aquarius), 64 gates × 6 lines; design = when the
  Sun was 88° before the natal Sun (bisection). **TCM calendar**: solar terms from the Sun's
  longitude (Lichun 315°), organ clock from local mean solar time (UTC + lon/15).
- **DB**: SQLite via EF Core **migrations** (`Data/Migrations`, restarted from one `Initial` on 2026-11-27);
  `Database.Migrate()` at startup. Add a migration for every schema change:
  `dotnet ef migrations add <Name> --project Dendera.Api --output-dir Data/Migrations`
  (run from `src/backend`; `dotnet tool restore` first).
- No auth (single user, self-hosted). A public instance needs auth (resolve `OwnerScope.Current`), rate limiting,
  and a DB-backed cache for external sources. The frontend is an installable PWA; Capacitor can wrap it later.

## Conventions

- Code, comments, identifiers, docs: **English**. User-facing UI text and rule texts:
  **Italian**, always through the i18n layer (no hard-coded user-facing strings in components or
  C#; today still partly in `Lexicon.cs` and `symbols.ts`, being moved). `it` is the only locale.
- Core stays pure: anything needing the network, the clock or the DB does not belong in
  `Dendera.Core` — pass the data in. Inject time (`TimeProvider`), seed randomness.
- Frontend: standalone components, signals for all async state (the app is zoneless —
  plain field mutation after an `await` will not re-render).
- UI: **design system in `src/frontend/src/styles.scss`** (2026-11-29): **wisdom** (slabs in three levels of grey floating apart, white words, flat gold engraving, bright blue details; few layers, a box is never
  inside a box) over the **universe** (the 3D behind everything: pitch black with red, amber, violet, a little green, no blue; a few richer notes for small touches). Gold (`--primary`, `--gold`) = primary, selected, rare; pale blue (`--accent`) = links and the 3D's lines; crimson = danger and tension. Canvas and 3D
  read the tokens through `core/theme.ts`. Type: **Noto Sans** for text, **Space Grotesk** for titles, all settings in the one line of
  `src/_font.scss` (read by `_type.scss`; exported by `/debug/font`), **JetBrains Mono** (numbers). Same for the icons (`src/icons.css`, every value; reference looks in `src/themes/icons/`) and the theme: `src/theme.css`, free CSS
  loaded after styles.scss, tried in `/debug/tema` (examples in `src/themes/`).
  Colours only through tokens; valence and
  school colours live in `core/visuals.ts`. **Never add generic global classes** (`.bar`, `.dot`…): prefix component classes.
  Every school, influence, signal kind and 3D overlay has its own icon in **Dendera's pack** (`core/glyphs.ts`,
  `<app-glyph key="school:tcm">`): add one for every new kind, influence or school. **Icons are SVG, one source** (2026-11-28):
  `core/icon-paint.ts` holds the materials (five tones each) and the pieces (plate, pipe, bezel, screw, ball). **Enamel**:
  light from the upper left, a glossy reflection, a soft light and shade that stop before the middle, a clear dark edge in the material's greyed
  shade, a faint back light below (cyan on warm, violet on cold). The mechanical look is a hint (a few notches, joints,
  screws), never gears everywhere; no halos; one main material plus one or two accents; readable at 14 px. The **planets**
  (`core/sky-icons.ts`) are the opposite: fully round by gradient (broad light, shade fading slowly into the flat colour,
  darker limb) with one sign in their own hue on true spherical geometry; no white, no halo. `<app-glyph>`, canvas
  (`drawSvg`, which paints large, scales down and repaints once loaded) and 3D textures all come from the same SVG.
  The look is `src/icons.css` (now Misurato's values), read by `core/icon-tune.ts` and tried as free CSS in `/debug/icone` (`pages/debug.ts`: Icone, Font,
  Tema, AI; development only). `src/themes/icons/*.css` are kept for reference, never loaded by the app.
  Only the interface's chrome (arrows, close, fold) uses **Material Symbols** (rounded) by symbol name. `src/index.html` loads only the used glyphs
  (`icon_names=`, sorted list): add every new name there too (`FrontendContractTests` checks it).
- **Event hierarchy** (`Dendera.Core/Events/Hierarchy.cs`): every event gets a deterministic tier (1 Epoca, 2 Stagione,
  3 Giorni, 4 Dettagli) and a score (rarity, personal, duration, exactness, weight). **Themes** (`Events/Themes.cs`):
  a story is a **crowded season of the life**: the stretch where the slow transits (Saturn–Pluto) to the natal chart, weighed together,
  stay in the top quarter of the 90 years. One season = one story with everything in it, from `LifeEventsAsync` (true spans, never a
  window's edges). The daily glance leaves its transits out unless one is exact that day. The AI never ranks: it only writes.
- **Navigation** (`core/nav.ts`): the URL says everything (place, instant `?t`, version `?v`, timeline window `?da&a`, sheets
  `?foglio`, full screen `?pieno`). One kept route (`homeMatcher`) for `/cielo /corpo /oggi /eventi /tempo`; `go` pushes, `adjust`
  replaces, `over`/`close` open and close things Back can close. Breadcrumb always visible. Phone = ≤ 820 px, the only
  breakpoint: 40 px on top, one bar at the bottom, controls in a floating button's sheet.
- **The instant** (`instant-pill.ts`): a pill that never changes width; its panel has the draggable strip of days (`day-strip.ts`).
  `store.settled` is the instant once it stops moving: heavy loads follow that one.
- **The 3D is one, in `app.ts`**, behind every page (`core/sky-stage.ts` says what it lights and where its centre falls). It opens on the solar system. Whole only in Oggi; the other pages are
  great tabs sliding in beside it (a narrow column); on a phone it is a small turning solar system on top, always of now (a tap opens `/cielo`).
- **Oggi**: the 3D beside one panel: the glance board and its levels (`components/glance/`), Dal diario, Eventi
  (`components/events/`, causes through four lenses, `core/events-model.ts`), Tempo, or the detail of what is picked.
  The observatory has eight sections of instruments (`core/instruments.ts`), each signal kind with its own drawing.
- The 3D's layers live in `components/sky/` (`SkyLayer`: build, frame, picks, dispose); `Visual.sky` is the layer key.
  The 3D (`body-sky.ts`, 2026-11-28) is **flat iconography in an orientable space**: no realistic models. The person
  is a picture chosen by biological sex (`core/figures.ts`: one config per picture, file + numbers): man and woman after
  **Vesalius' Epitome** (1642 ed., Wellcome, CC BY 4.0; intersex = the woman); the sex is required
  (a profile without it is sent to its page, never guessed); the credit is in the profile page. Upright and still on screen; the nodes are its stars, which
  converge into the Earth when zooming out (everything around the body is gone before the Earth appears); the Sun, the Moon and the planets
  are the **same icons as the timeline** (`core/sky-icons.ts`, shared SVG), always visible, at their real
  azimuth/altitude on a compact celestial sphere. **No modes**: overlays that can be switched off (nodes, influences,
  horizon, ecliptic, stars, constellations from `public/sky/sky.json` d3-celestial BSD-3, equator, Human Design);
  with all off only the body and the bodies remain. Zooming out morphs the sky into a **compact solar system** in one
  continuous motion (true heliocentric directions, distance by rank, the person = the Earth). Influences are soft
  animated ribbons from a planet to the nodes it touches. Hover names things, a click on overlapping things zooms in.
- UI vocabulary: **Fatti** (observatory events, no school) and **Letture** (what a school makes of them, with its
  valence); **Segnali** are the raw curves. Every visual comes from `core/visuals.ts`.
- Never `git commit` / `git push`: we commit ourselves. No AI attribution anywhere.

## Running

Dev runs on Linux / WSL (the Windows build of process-compose has no detached mode).
`npm run build` writes the SPA into `Dendera.Api/wwwroot`, which can crash a running `dotnet watch`:
restart the api process afterwards (`process-compose process restart api -U -u <socket>`).
Toolchain pins: `global.json` (.NET SDK), `src/frontend/.node-version` (Node, exact).

```bash
./scripts/run.sh             # API (:5180, dotnet watch) + Angular dev server (:4200) under process-compose
./scripts/run.sh --stop      # stop the stack; ./scripts/dev-server.sh / dev-spa.sh run one side alone
./scripts/run.sh --background  # start without the TUI; DENDERA_HOST=0.0.0.0 (.env) serves on every interface
cd src/backend && dotnet test
./scripts/prod-test.sh       # build the production image and run it (docker-compose.yml, :8080)
```

Production = **one container** (root `Dockerfile`, same pattern as the sibling `lodge`
project): Node stage builds the SPA into `Dendera.Api/wwwroot`, SDK stage publishes the API,
aspnet runtime serves both; SQLite at `/data/dendera.db` (volume). Base images are pinned by
digest. `DENDERA_VERSION` build arg → InformationalVersion → `/api/health`.

## Roadmap after MVP

**Current plan (2026-11-27): `docs/plans/dendera-2.md`** — the rebuild described in "Dendera 2"
above. Prototypes that led to it (private claude.ai artifacts): graphical ephemeris
https://claude.ai/artifact/9JQ7fw1AaL3ZLXzsexBDLX, briefing https://claude.ai/artifact/HkTjTSsehReWMn6StdhQXE,
"Oggi" screen (3D body + timeline) https://claude.ai/artifact/SsVbpGKvmYhLbfvzjjX8EJ.

Previous plan: `docs/plans/schools-and-influences.md` (new pure influences, richer schools, new
schools with declared lineages so agreement between independent traditions can be read). Highlights:

- More signals: solar flares / solar wind (NOAA SWPC), Open-Meteo air quality and pollen.
- Persist Schumann (and other short-history) samples in SQLite to build history.
- Automatic per-person weight tuning.
- Dedicated TCM organ zones on the body map if the mapping proves too coarse.
- Decans, fixed stars, profections / time-lord techniques (Hellenistic).
- Friends/circle mode: compare journals of several people against the same sky.
- Public multi-user instance (auth, isolation, DB-backed signal cache, i18n).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- `graphify-out/` is git-ignored: on a fresh clone run `pipx install graphifyy==0.9.123`, then `graphify update .` (seconds, no LLM).
- The graph holds code only. Rule and locale JSON (`rules/`, `locales/`, `public/i18n/`) and `docs/` are not in it: read or grep those directly. `graphify affected` can miss uses: confirm with grep before a rename or removal.

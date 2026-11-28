# Plan — Dendera 2: observatory, events, lean schools, narrator

Status: **built** (2026-11-27), steps 0–11 in one pass; see "Done and left" at the end. Supersedes `events-and-briefing.md` (deleted). The target model is
summarised in `CLAUDE.md` → "Dendera 2"; this file is the how and the order.

## Handover (read first if you start from a fresh chat)

- Read `CLAUDE.md` (especially "Dendera 2"), then this file. `docs/signals-and-rules.md` and the
  zone-rarity parts of `docs/plans/calibration.md` describe the **legacy** model being replaced.
- House rules are unchanged. Never commit. Code and docs in English. `Dendera.Core` stays pure. Every
  step ends with `dotnet test` and `npm run build` green.
- New house rule: **no user-facing string outside the i18n layer**, backend or frontend. `it` is the only
  locale. Do not add English.
- Every number of a tradition carries its source, or is marked "convenzione dello strumento". Steps that
  write school content start with a **research pass** reported to the owner (author, work, chapter).
- The owner throws away freely: legacy code is deleted, not kept behind flags. Parked schools are moved,
  not deleted (they will be ported).

## Decisions taken with the owner (2026-11-27)

1. Events in two families: **facts** (observatory, no school) and **readings** (schools). Yes.
2. Correspondences between body nodes (Fegato ↔ collera) belong to **schools**. Yes.
3. Home = **3D body** inside its sky, **timeline below**, expandable to full screen.
4. **LLM narrator**: describes events (static paragraphs are the default and fallback) and writes the daily
   glance. It runs automatically for a few days around today, on demand (a button) for any other date.
   Any date stays selectable (1945, 2088), limited only by what each influence covers, shown in the UI.
5. First schools: **traditional astrology with melothesia, biometeorology, chronobiology, Human Design**.
6. Aesthetics later. Now: the scaffold and a simple 3D model, but **everything that must be visible is
   visible** (planets, signs, phases, Sun, gates, emotions, organs…), however plain.
7. **Professional i18n scaffold from day one**, backend and frontend, switchable language, only Italian.

## The model

### Signals and facts (observatory)

- Influences and `Signal` stay as they are. They are solid and reused.
- **Observatory rules** (`rules/observatory.json`, owned by no school) turn signals into **facts**:
  stations, retrograde periods, ingresses, lunations, eclipses, transits to natal points (with passes),
  sky aspects, pressure fronts, heat and cold spells, geomagnetic storms, air-quality episodes, solar terms,
  Human Design gate entries, profection years, dasha periods. A fact never carries a valence or a body node.
- Every **signal kind** and every **fact kind** declares a **visual**: a 3D primitive (planet on the ring,
  Moon with its phase, aurora, gate on the mandala…), a card, and a timeline lane type (curve, bar, points,
  ephemeris line). A test fails if a kind has no visual.

### Rules, format v2 (the same format for observatory and schools)

```jsonc
{
  "id": "mercury-retro-opposite-sun",
  "reads": { "kind": "transit-aspect", "tags": { "transitBody": "mercury", "natalPoint": "sun", "aspect": "opposition" },
             "minIntensity": 0.5 },          // or a fact kind; optional "during": another fact
  "event": { "subjects": ["transitBody", "natalPoint", "aspect"],   // identity, used to merge intervals
             "mergeGapDays": 40,                                    // retrograde passes → one event
             "peaks": "exact" },                                    // exact (refined) | max
  "lands": { "zones": ["mind", "nerves"], "zonesFrom": ["natalPoint"], "valence": "tension", "weight": 0.6 },
  "source": "Tolomeo, Tetrabiblos I.4; Lilly, Christian Astrology p. 115"
}
```

Texts are **not** in the rule file. They live in the locale bundle, keyed by rule id (see i18n):
`name` (cause → effect, self-explanatory), `why` (the "perché" paragraph, in prose, down to the root:
"la Luna si tira il mare, e tu sei fatto d'acqua"), `detail` (a template with live values: dates, orb,
passes). `lands` is absent in observatory rules.

### Events

- **One engine** (Core, pure). A rule is evaluated on the signal tracks of a window. The intervals where it
  holds become events. Intervals with the same rule and subjects closer than `mergeGapDays` merge into one
  event with several **peaks**. For `peaks: "exact"` the peak time is refined by bisection on the ephemeris.
- `Event { id (stable: rule + subjects + first peak), family (fact|reading), rule, school?, subjects,
  start, peaks[], end, phase(at), valence?, zones?, weight?, frequency, signalKeys, factIds }`.
- **Frequency**: how often an event of this rule and these subjects happens to this person. For sky rules it
  comes from a scan of the person's 90-year life (reusing `PersonalReference`'s seeding and cache). For
  weather rules it comes from the climate fixtures of the ritual. It renders as "ogni mese", "ogni 12 anni",
  "una volta nella vita". The cost of the 90-year scan is measured in a spike first (step 2). Analytic
  periods for planetary cycles are the fallback if it is too slow.
- **Node light** in 3D comes from the active readings on that node (weight × intensity, coloured by
  valence). The zone-rarity quantile tables are retired.

### Body

- The vocabulary keeps its nodes (`BodyZones`) and gains a **hierarchy**: `parent` (system → organ → part),
  owned by the vocabulary.
- **Correspondences** become edges declared by schools (`"relations": [{ "from": "zf-liver", "to": "anger",
  "kind": "governs" }]`), with their own text keys. Selecting a node shows its parent, its children and its
  relations, each in the colour of the school that declares it.

### Storage and the journal

- Readings whose window touches a day are **snapshotted** (`Readings` table: profile, event id, rule,
  rule-file hash, window, valence, zones, created at). A reading counts as a prediction only for journal days
  after its `createdAt`.
- The journal stays. The correlation engine gains **event-conditioned tests**: for each rule, the journal
  metrics on days inside its readings vs other days (permutation test, BH across rules). This gives each
  school a **track record**, shown in its encyclopedia page.

### Any date and coverage

- `InfluenceInfo` gains **coverage**: earliest and latest instant it can answer, absolute or relative to now.
  Examples: ephemeris, Astronomy Engine's validity range; Kp, GFZ from 1932; weather, Open-Meteo archive
  from 1940 to the forecast horizon; air quality, from the CAMS start; NOAA and Schumann, only what
  `SampleStore` has collected.
- Every response for a range says which influences cover it, fully, partly or not at all. The UI shows
  uncovered lanes and sources as "non disponibile per questa data".

### i18n

- **Backend**: locale bundles in `src/backend/locales/it/` (lexicon, influence and kind names, body nodes,
  UI-side strings the API must produce) and `src/backend/rules/<school>.it.json` (rule names, why
  paragraphs, detail templates, relation texts). ICU-style messages for plurals and values ("3 passaggi",
  "orb 0,2°"). Locale resolution: `?lang=`, then the profile preference, then `it`. Numbers and dates are
  formatted with the culture. `Lexicon.cs` becomes a thin reader over the bundle.
- **Frontend**: a runtime i18n library (Transloco, or Angular's built-in i18n if runtime switching works
  well enough in Angular 22; decided in step 1), JSON bundles in `src/frontend/src/i18n/it.json`, a language
  switch in the profile (one entry for now). `symbols.ts` names move to the bundle. Dates and numbers go
  through `Intl` with the active locale.
- **Tests**: every key referenced by code, rules and visuals exists in `it`. No Italian literal in
  components or C# outside the bundles (a lint or grep test).
- **LLM**: receives the language and answers in it.

### Narrator (LLM)

- **Settings**: OpenRouter token and model, stored encrypted (ASP.NET Data Protection) and never sent to the
  frontend; an "auto window" (default: yesterday to 3 days ahead) and a monthly call cap.
- **Calls**: `describe(event)` and `glance(date)`. The payload holds the facts and readings of the window,
  their static texts, frequencies, the time lords and the recent journal. No name, birth date or place, only
  positions and age. Structured output with citations. The backend drops sentences whose citations are not in
  the payload.
- **When**: a hosted scheduler fills the auto window once a day and when its events change. Any other date
  goes through a "Genera con l'AI" button. Results are cached (`Narrations`: profile, kind, date or event,
  lang, payload hash, model).
- **UI**: every text says whether it is static or written by the AI. Without a token everything still works
  on static texts.

### UI (scaffold, plain looks)

- **Home**: the 3D body inside the sky ring (planets at real longitudes, signs, Moon phase, Sun, aurora for
  Kp, HD gates as a mandala ring) plus a **timeline dock** below, expandable to full screen. A **date-time
  pill** works for any date and shows coverage. The **glance** paragraph sits on top.
- **Timeline**: zoom from hours to decades, pan, a "now" line. Lanes, each collapsible and groupable by
  source, by school or by body:
  - **Cielo**, a graphical ephemeris with natal lines and 360°/90°/30° folds, from the prototype;
  - **Fatti** and **Letture**, as bars with peaks;
  - **Segnali**, as raw curves;
  - **Diario**, as a colour strip.
  Data is fetched per window with a level of detail matched to the zoom (hourly samples for days, daily for
  months, weekly for years).
- **Detail panel**: for an event, what it is, its peaks, the readings of each school with their why
  paragraphs, the narrator text, the nodes in 3D and the journal question. For a body node, its hierarchy,
  its relations and the readings on it. For a signal, its card and its lane.
- **Osservatorio**: every influence and kind, schematically, with its visual and coverage.
- **Scuole** (encyclopedia): per school, its paragraphs, its rules (name, why, what it reads, what it
  produces, the small in → rule → out graph), its relations and its track record.
- **Diario** and **Profilo** (with language and narrator settings).
- Deleted: Adesso (Sankey, cause tree, chain panel, layer panel), insights by zone, zone rarity in the UI.

## Steps

Each step ends green. From step 7 to step 8 the frontend is rebuilt. Between them the API stays usable and
the old pages may break.

0. **Docs.** `CLAUDE.md` is done (2026-11-27). Update `docs/vision.md` to the new stance. Write
   `docs/rules-and-events.md`, which replaces `signals-and-rules.md` at the end.
1. **i18n foundation.** Backend bundles, locale resolution, ICU formatting, `Lexicon` over the bundle.
   Frontend library choice (short spike) and bundle. Move today's strings (Lexicon, symbols, influence
   texts). Add the key-existence and no-literal tests.
2. **Event engine and observatory.** Rule format v2 parser and validation, interval evaluation, merging,
   exact peaks, `rules/observatory.json` with the sky facts first, then environment, calendar and life-period
   facts. Frequency scan, with the cost spike first. Fixture tests, verified on 2026-11-24/27:
   - Saturn stations direct 2026-12-11 at 7°56' Aries; Jupiter stations retrograde 2026-12-13 at 27°01' Leo;
     Neptune stations direct 2026-12-13/14 at 1°36'–1°37' Aries;
   - for profile "Paride" (born 2001-05-06 06:30 CEST, Catania): Mercury opposite natal Sun is one event with
     peaks on 2026-10-15, 11-02 and 11-27; Pluto on the MC peaks on 2026-02-23, 07-25 and 2027-01-01; Uranus
     on natal Saturn peaks on 2026-05-29, 2027-01-18 and 03-02, with a station on 2027-02-09 at 1°40' Gemini;
   - the cluster of three slow stations within 3 days happens once in 2001–2091.
3. **Body v2.** Hierarchy in the vocabulary, relations as school data, validation, API shape.
4. **First four schools in v2.** Research pass, then traditional astrology with melothesia (merged),
   biometeorology, chronobiology and Human Design: rules, relations, `it` texts with why paragraphs. Move
   the other eight to `rules/parked/`, not loaded, with their tests disabled.
5. **Coverage.** `InfluenceInfo` coverage, per-range availability in responses, `SampleStore` history
   reported for NOAA and Schumann.
6. **Storage.** `Readings` snapshot table and migration, written when a window touching a day is computed.
   The journal is unchanged.
7. **API v2.** `GET /api/catalog` (influences, kinds with visual ids, rules with texts, body with hierarchy
   and relations), `GET /api/profiles/{id}/moment?at` (sky, active signals, facts, readings, node lights),
   `GET .../timeline?from&to&lod` (tracks), `GET .../events?from&to` (facts and readings with frequency and
   coverage). Remove the legacy endpoints.
8. **Frontend v2 scaffold.** New shell and routes; home with a simple 3D body (reuse `body-3d/` where it
   helps, simplify where it does not) and the full sky; timeline dock with full screen, zoom, lanes and LOD;
   date-time pill with coverage; detail panels; Osservatorio; Scuole; Diario; Profilo. Visual catalogue
   registry plus the test that every kind has a visual. Delete Adesso and insights.
9. **Narrator.** Settings and encryption, OpenRouter client, payload builder, prompts as versioned files
   (`src/backend/prompts/it/`), structured output and validation, cache, scheduler for the auto window,
   "Genera con l'AI" button, static/AI badges.
10. **Journal v2.** Event-conditioned tests on stored readings, track record per school and rule, journal
    questions from the day's readings.
11. **Cleanup.** Remove zone rarity, the node quantile tables and the parts of the ritual nobody uses (keep
    the climate fixtures if weather frequency uses them). Finish `docs/rules-and-events.md`, delete
    `signals-and-rules.md`, refresh `CLAUDE.md`.

## Answers (2026-11-27)

1. **No default model or endpoint.** The narrator is off until the user enters an endpoint (OpenAI-compatible,
   e.g. OpenRouter), an API key and a model in the settings.
2. Auto window: **3 days** (yesterday to +1, or today to +2; pick in step 9 and make it configurable).
3. 3D body: whatever is simplest now and leaves room for a professional one later. Proposal: a plain
   figure behind a **stable interface** (`BodyView`: anchors, node lights, relations, selection, sky).
   The future figure replaces the implementation, not the contract.
4. All parked schools will be ported; the order does not matter.
5. Paride's 31 fake journal days were deleted on 2026-11-27 (backup in the session scratchpad). Two real
   days remain.

## Platform: installable PWA, mobile-first (2026-11-27)

The owner wants a mobile app and a website. The decision is **one Angular codebase, mobile-first, shipped as
an installable PWA**. The same build is the website. Capacitor can wrap it later for the stores, if push
or store presence are needed. Flutter was rejected: it means rewriting everything, its 3D is weaker than
three.js, and it would split app and site.

Scaffold now, as part of step 8:
- `@angular/pwa`: manifest, icons, service worker. Cache the shell and the catalog. Data is network-first.
- Mobile-first layout: home as a full-screen 3D body, the timeline as a bottom sheet that expands to full
  screen, detail panels as sheets. Desktop is the wide variant of the same layout.
- Touch first: pinch to zoom the timeline, drag to orbit, no hover-only information.

Seams for accounts and the "cerchia" of friends, which are **not built now**:
- `Profile.OwnerId` (nullable; one implicit local owner today) and every query scoped by owner in one place.
- A versioned API (`/api/v2`) that is stateless and ready for a bearer token.
- No personal data in URLs or logs.

One server, two modes, by configuration: `auth: none` (self-hosted, one implicit owner, today) and accounts
(public instance, later). Same container, same code.

Offline option, later: `Dendera.Core` is pure, so it can also be compiled to WebAssembly and run inside the
PWA (ephemeris, facts, readings without a server). External feeds, the shared journal and accounts stay on
the server. This is one more reason to keep Core free of I/O. Embedding the ASP.NET server inside an Android
app is not planned.

Birth data plus a health journal is sensitive data (GDPR special category). The social part needs consent and
sharing designed per item before any public instance.

## Done and left (2026-11-27)

Done: i18n layer (backend `Localizer` + bundles, frontend `I18n` + `t`, key tests); rule format v2 and one event engine
(merging passes, exact peaks on orb minima, clusters, readings on facts); observatory facts; the four schools ported
with rewritten "why" paragraphs and body relations; body hierarchy; influence coverage; readings snapshots and the
track record; narrator (settings, encryption, OpenAI-compatible client, validation, cache, scheduler); `/api`
rewritten (no v2 prefix: nobody used v1), migrations restarted from `Initial`; frontend rebuilt as an installable PWA
(home = 3D body + sky + glance + timeline dock with full screen, observatory, encyclopedia, journal, profile);
legacy removed (zone rarity, quantile tables, calibration ritual and fixtures, Adesso, insights). Tests on the real
sky: the December 2026 stations and their once-in-a-life cluster, Paride's Mercury, Pluto and Uranus passes.

Done after (2026-11-28): timeline as a trend viewer (one calendar year loaded at a time, reorderable and collapsible
blocks, right-drag to zoom, double click, graphical ephemeris with planet drawings, retrograde halos, transit rings,
the Sun's sign band, a reading guide); the global date picker with time playback; the 3D wheel turned to the current
Ascendant with the horizon, faint planet → node threads for the strongest readings, a layer selector; "In arrivo"
(`/upcoming`, browser notifications while the app is open) and the weekly summary (`/week`, prompt `week.md`); TCM
and tantric yoga ported to v2 (their v1 "node" second-pass rules became node relations); providers' details made
language-neutral; a climate table (the last 10 years of Open-Meteo and GFZ at the person's place) gives weather and
storm events a frequency; per-pass tags in the engine (each retrograde keeps its own sign); the Docker image builds and
answers.

Done after (2026-11-28, second round): deterministic event hierarchy (tiers and scores) and themes (long stories per
slow planet, one narrator card each, cached by theme id; the daily glance no longer repeats them); the Oggi page as
full-screen 3D + one right panel with three foldable/full-screen sections; the "Isu" design system on the M3 theme
(Manrope, Syncopate, JetBrains Mono, flat surfaces); the 3D rebuilt as the real sky sphere around a standing person
(alt/az from the moment's frame, stars and constellations, ecliptic and equator, Sun/Moon lighting, bloom, hover,
zoom on overlaps, preset views).

Open points (decided to do later):
- **3D**: natal points in the sphere view; planet names on the icons in the solar view; centring the solar view on a
  clicked planet.
- **Themes**: the AI could also merge themes into one card (e.g. Pluto + Uranus together); today one card per slow
  planet, chosen deterministically (top 3 by score).
- **M3 components**: the Angular Material theme is in place; the date picker and the segmented buttons are still the
  app's own controls styled as M3, not `mat-datepicker`/`mat-button-toggle`.
- **Evening journal reminder** as a real push notification, and a "Chi ti descrive meglio" page (schools ranked on the
  person's journal, in plain sentences).
- **Real Web Push** (VAPID, a service-worker push handler, subscriptions in the DB): today notifications only fire while
  the app is open.
- **Several profiles on the same sky** (friends/couple mode: "oggi pesa su entrambi").
- **The 3D's aesthetic pass**: a professional figure and sky behind the same `BodyView` inputs.
- **The other parked schools** (ayurveda, galenic medicine, jyotish, kabbalah, Steiner) in the v2 format.
- TCM's rich v1 extras (natal amplification, saturation, the five-element table) were not carried over: the engine
  has no second pass; the Sheng/Ke cycles live on only as relations.

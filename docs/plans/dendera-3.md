# Dendera: list of changes

Ordinary edits to an existing app. Work alone, in this chat, one item at a time, top to bottom. **No subagents, no parallel work, no plan mode.**
Tick `[x]` as you go; a new chat starts from the first unticked box. Do not read the code upfront: use
`graphify query "..."` for what the item touches, then open only those lines.

- House rules are in `CLAUDE.md` (i18n, pure Core, zoneless signals, tokens). Never commit, push, checkout, stash, reset.
- Change only what the item needs; delete what you replace. If the code disagrees with this list, take the simplest fix that gives the result.
- After each item: `dotnet test` (`src/backend`, dotnet in `~/.dotnet`), `npx ng build` (`src/frontend`, Node 24.22.3 via nvm). Red = fix it before going on.
  After each numbered section: look at it in the browser at 390×844 and desktop, or say it was not checked.
- Never call the real model: tests use a fake HTTP handler, the UI uses the mock data of 3.8. Never print the narrator key.
- Schema: one migration `Initial`, regenerated only in 1.7 and 3.2 (delete `Data/Migrations/*.cs`, `dotnet ef migrations add Initial
  --project Dendera.Api --output-dir Data/Migrations`). No data migration. Then, API stopped: move `dendera.db*` to `~/dendera-backups/` (never
  delete), start once, copy back only `Profiles` and the `Settings` rows `narrator.*` and `retention`. Do not touch the `keys` folder.
- Answer Paride in Italian, short.

## 1. Glance: stop rewriting, keep versions

Today the cache key is a hash of the whole payload (forecast, journal, texts), so the hourly scheduler keeps rewriting in place.

- [x] 1.1 `Program.cs`: register `NarratorScheduler` only if `Dendera:NarratorAuto` (default true); false in `appsettings.Development.json`.
- [x] 1.2 Core `EventMatch`: `Same(a, b, gap)` = same `RuleKey` and `SubjectKey`, spans overlapping or closer than gap. `Pair` one-to-one (largest overlap,
  then nearest start). `Key` = FNV-1a 64 hex of `ruleKey|subjectKey` + `-` + first peak (else start) `yyyyMMdd`. Add `SubjectKey`, `Key` to `EventView` and `DEvent`.
- [x] 1.3 True spans: `/moment` (±36 h) and the day payload cut long events, so durations and tiers are wrong. New `SpanService`: coarse pass, step 12 h, month −400 d…+431 d,
  the sources of `FrequencyService.ScanSources`, spans ≥ 2 days, kept in `ViewCache` 30 days. In `TimelineService.ComputeAsync`, when step ≤ 3 h, an event open at an edge takes
  start, end, outer peaks and open flags from its coarse span; rebuild its id and remap `FactIds`.
- [x] 1.4 Link facts and readings: `FactIds` is empty on all readings. At the end of `ComputeAsync` fill it with the facts sharing a `SignalKeys` entry and overlapping (max 3, largest overlap).
- [x] 1.5 `SnapshotAsync`: store a reading only if step ≤ 3 h or duration ≥ 4 steps; if `Same` (gap = step) as a stored one, widen that row and keep `CreatedAt`. Add `ReadingSnapshot.SubjectKey`.
- [x] 1.6 Story ids change with the window. New table `Story` (Id, ProfileId, Bodies, MembersJson, Start, End, UpdatedAt). A theme takes the id of the stored story sharing a body and at least
  half of the members of the smaller set (`Same`, gap 10 d); else a new id.
- [x] 1.7 `Narration` = document (ProfileId, Kind, Subject, Language). `NarrationVersion`: Id, NarrationId, Number, Trigger (first/refresh/manual/mock), Model, PromptVersion, Json, InputsJson
  (events told: rule, subject, title, start, end, peaks, tier), ContextJson (schools, profile fingerprint), CreatedAt. Append only. Kinds: day, week, month, year, chapter, self, story, event,
  suggestions. Prompts: `glance.md`→`day.md`, `theme.md`→`story.md`. Regenerate `Initial`.
- [x] 1.8 `EnsureAsync` (writes only when no version exists; all the scheduler uses) and `WriteAsync` (always a new version). Lock per profile+kind+subject+language, check again inside.
  Invalid answer: one retry, then error, nothing stored. Scheduler skips a failed key for 6 h.
- [x] 1.9 Core `GlanceDiff` instead of the hash: told events vs all events of the period → `gone`, `new` (in the first half of today's ranking), `moved` (edge or peak inside the period), plus schools/profile
  changed. Max 5. Move tolerance / match gap: day 6 h/36 h, week 24 h/72 h, month 48 h/5 d, year, story, event 7 d/15 d, chapter, self 30 d/60 d. Frequency, age, rule texts and journal
  never count. Wait for both life and climate tables first.
- [x] 1.10 API replacing glance, week, theme-POST, event narration: `GET /profiles/{id}/glances/{kind}/{subject}?v=` (DB only: version and list), `GET …/freshness` (fresh/stale/none, past,
  reasons in words), `POST …`. Dates in the person's time zone. Events by `Key`.
- [x] 1.11 `version-picker` on the cards: "v3 · oggi 14:20", "Non aggiornato" with the reasons ("È andata diversamente" if past), **Rifai**. Never rewritten automatically.
- [x] 1.12 `Dendera.Api.Tests` (in-memory SQLite, fake HTTP, fake clock): scheduler ×10 with moving forecast = 1 call; two parallel = 1 call; POST twice = 2 versions; invalid twice = none;
  peak +2 h fresh, +9 h stale; story id stable over 60 days.

## 2. Timeline (`components/timeline.ts`)

- [x] 2.1 Jumps: `[at]="store.instant()"` is a new Date each time and an effect snaps the view to it. Pass `store.at()` (null = now), delete the effect. The view moves only for pan, zoom, Oggi, "Torna", links.
- [x] 2.2 Handle `pointercancel`: clear pinch, drag, brush, press. After a pinch, the remaining finger starts a new drag. Pinch keeps the time under the midpoint.
- [x] 2.3 Zoom buttons keep the centre. During a gesture row heights are frozen; on settling the row under the pointer stays where it was.
- [x] 2.4 `reveal()`: button "Torna a qualcosa di visibile", and a floating pill when no data or the instant is out of view. Keeps zoom, goes to the selected event, else the instant, else the nearest
  loaded data. Double click anywhere = `reveal()`; remove the old double click and `focusEvent`. Single click on an event waits 220 ms.
- [x] 2.5 Centre bar on an overlay canvas: fixed at the centre of the plot, with all planets (and Moon) at the longitudes interpolated at that time, on their lines, following the scroll. Close ones
  spread sideways in planet order with a lead; ℞ and halo if retrograde; spark on natal crossings; curve values; date label; button "Vai a questo giorno". Fixed copies fade near it. It does not set the instant.
- [x] 2.6 Canvas fonts: Inter and IBM Plex Mono are not loaded; use the app's. Update the guide texts.

## 3. Journal

- [x] 3.1 Vocabulary `src/backend/journal/parameters.json` + `locales/it/journal.json`, validated. Fields: code, group, scale (presence, level 0–4, minutes, hours, count), body node, worse (+, −, 0), absentWhenSilent, confounder.
  sleep: sleep-quality, sleep-hours, sleep-latency, awakenings, insomnia, dreams-vivid, nightmares · energy: energy, fatigue, restlessness, heaviness · mood: mood, joy, sadness, anger, irritability,
  anxiety, worry, calm, crying, euphoria, stress · mind: focus, confusion, memory, motivation, creativity, rumination, intuition · pain: headache, migraine, eye-strain, ear-ringing, neck-pain,
  shoulder-pain, back-pain, joint-pain, knee-pain, muscle-pain, cramps, tooth-pain, foot-pain · gut: digestion, nausea, acidity, bloating, diarrhea, constipation, appetite · breath: congestion, sore-throat,
  cough, allergy · heart: palpitations, dizziness · skin: skin-irritation · fluids: swelling, thirst, feeling-cold, feeling-hot · body: body-comfort, head-comfort · cycle (female, intersex): menstruation,
  menstrual-pain · desire: libido · social: sociability, conflict, loneliness · work: productivity · event: illness, accident · confounder: alcohol, coffee, heavy-meal, training, travel, late-night, medicine, deadline.
  Symptoms are absentWhenSilent; general levels are not.
- [x] 3.2 Tables: `JournalDay` (Date, IllnessOnset), `JournalText` (Date, At?, Text, Source user/mock, ExtractedAt?, ExtractError?), `JournalObservation` (Date, TextId?, Code, Value, Onset?, Quote?, Confidence,
  Source llm/user/chip/implied/mock, Status proposed/edited/rejected, ExtractorVersion), `JournalCustom` (Code, Name, Scale), `JournalPrediction` (CorrespondenceId, EventKey, Code, From, To,
  Level, CreatedAt, FirstShownAt?, Outcome?, Mock). Regenerate `Initial`. Until section 6, `TrackRecord` reads 8 codes (value + 1).
- [x] 3.3 `JournalReader`: text saved at once, read in background with the narrator's endpoint, after consent (`journal.llm`). Extract the HTTP call to `LlmClient`. The model sees only text, date and vocabulary, never events.
- [x] 3.4 Prompt `journal.md`: only what the person says of themselves that day; code, value, exact quote, onset, confidence; negation = 0; no causes; JSON `{observations, other}`.
  Drop unknown codes, bad values, quotes not in the text, confidence < 0.4. Texts ≥ 12 words: missing absentWhenSilent codes = 0, `implied`. User edits and rejections survive re-reading.
- [x] 3.5 API: days list (date, tone, 3 codes), day page, texts CRUD, observation edit/reject, re-read, onset, consent, vocabulary.
- [x] 3.6 `/diario`: day page (autosave box, underlined quotes, editable parameters, six chips "mal di testa? no · un po' · forte" for the most reported, facts of the day) and month calendar (colour by tone, group icons).
- [x] 3.7 Accept an "altro" as a personal parameter. Timeline journal row coloured by tone.
- [x] 3.8 Dev only: `POST/DELETE /api/dev/mock?profile=&days=500&what=journal,narrations,suggestions`. No LLM, seeded, all marked mock, idempotent, never on a day with user text. Italian template sentences, 85 % of days, 10 %
  confounders. Planted (in/out): pressure-swing→headache .75/.10, full-moon ±1 d→insomnia .65/.12, geomagnetic-storm→anxiety .55/.15, humid-air→heaviness .6/.2, retrograde saturn→headache .45/.18, retrograde
  mercury→confusion .5/.2, mars transits→anger .5/.15, noise: knee-pain 5 %. Backdated snapshots (`RuleVersion` ending `+mock`). Banner with "Elimina". Run it and leave it.

## 4. Theme and font lab

- [x] 4.1 Tokens: bg `#070b14`, bg-2 `#0b1322`, surface `rgba(16,26,46,.88)`, surface-solid `#101a2e`, surface-raised `#18253f`, line `rgba(236,222,190,.10)`, line-strong `.20`, text `#f3efe6`, muted `#a7b0c2`,
  faint `#7c879c`, accent azure `#8fb3ee`, primary terracotta `#d4754f` (ink `#1a0d07`), gold `#dcb96e`, white for titles and numbers, crimson `#f0616d` = danger and valence tension. Remove `--isu*`, `--marble`, `--panel*`,
  `--hud-glass*`, `--violet`, `--carnelian`. M3 azure with overrides. Azure = interactive, terracotta = primary/selected, gold = ornament and rarity.
- [x] 4.2 `core/theme.ts` reads tokens for canvas and 3D; replace literals in `timeline.ts` and `body-sky.ts` (not icon materials).
- [x] 4.3 Ornament: `.d-etched` (gold hairline, 36 ticks), `.d-corners` (gold corner lines). Isu mood, our own drawing. No blur or glow.
- [x] 4.4 `/debug/tema` (dev): two slots, titles and paragraphs; any Google Font by name or link, loaded at run time, with available weights and missing glyphs (àèéìòù°′); sliders for size, weight, spacing, line, case,
  axes; title effects (inciso, oro, contorno, maiuscoletto); real sample at phone and full width, up to 4 side by side; "prova in tutta l'app"; export SCSS. Keep current fonts.

## 5. Navigation and phone

- [x] 5.1 One kept route (custom `UrlMatcher`, no nested outlet) for `/cielo[/body]`, `/corpo/:node`, `/oggi[/giorno|settimana|mese|anno|capitolo|io/subject]`, `/oggi/storia/:id`, `/oggi/dal-diario[/id]`, `/eventi[/key]`,
  `/tempo`; plus `/osservatorio/:section/:instrument`, `/scuole/:id/:rule`, `/diario/chi-ci-azzecca[/id]`, `/diario/:date`, `/profilo/:section`. `?t=` instant, `?v=` version, `?da&a` timeline.
- [x] 5.2 `core/nav.ts`: `parsePlace(url)`, `place`, `crumbs`, `go` (push), `adjust` (replace: filters, zoom, playback), sheets in the URL so Back closes them. Home's tab, selection, open card and full screen
  derive from it. "Selezione" tab removed: detail is one level deeper. Scroll kept per URL. `GET /profiles/{id}/events/{key}` for opened links.
- [x] 5.3 Breadcrumb always visible; on a phone the middle collapses to `…`.
- [x] 5.4 Phone (≤ 820 px, the only breakpoint): top 40 px = breadcrumb + date chip (opens a sheet); one bottom bar = Cielo, Oggi, Eventi, Tempo, Altro (sheet: Diario, Dal diario, Osservatorio, Scuole, Profilo). Page
  controls in one floating button → sheet. Every other bar goes. Panels edge to edge, no margin, border or radius; same in desktop full screen. Targets 44 px, safe areas, 3D ignores the 16 px side edges and pauses when hidden.

## 6. Glance levels and board

- [x] 6.1 Core `Periods`: day, week, month, year, chapter (between Saturn's quarters to natal Saturn, first crossing, ≥ 5 years apart), self. Prompts `month, year, chapter, self`. Higher levels' headlines passed as
  "già detto" (not an input). Keep tier 1–2 events of the life scan for chapter and self. Scheduler ensures each current period. `GET …/glances/board`.
- [x] 6.2 Board: day card big, five level cards with a small animated icon each, then story cards. Level page with ‹ ›, versions, cited events. Split out of `home.ts` into `components/glance/`.
- [x] 6.3 `GET /api/ephemeris/path?body&from&to&n` (apparent lon, lat, speed; helio body and Earth). `mini-orbit` SVG, animated only while visible: loop (transit, station, ingress, fixed-star), orbit (retrograde), pair
  (sky-aspect), eclipse, phase (lunations, perigee), crowd (clusters). `STORY_SCENES` in `visuals.ts`, contract test. Reduced motion: still.
- [x] 6.4 Mock narrations: 3 versions per level and for 3 stories; day stale, week fresh; skip documents with real versions.

## 7. Events

- [x] 7.1 `core/events-model.ts`: cause = a fact with its linked readings, or readings without a fact grouped by signals. Inside, readings merged by valence + body column ("3 scuole: tensione sulla gola").
- [x] 7.2 Lenses (in the URL): **chi agisce** (slower planet; else Luna, Luce, Campo, Aria, Calendari, Vita), **dove tocca** (testa, respiro, cuore, digestione, liquidi, struttura, gambe, vitalità, psiche, vita; by node, else parent,
  else seat; contract test), **quando** (culmine, inizia, finisce, sottofondo, in arrivo), **chi lo dice** (schools, then agreement across lineages). Order: tier, then weight.
- [x] 7.3 "Adesso conta" on top (max 5: peak ≤ 24 h, once in a life, tier, personal). Group = icon, sentence, tension/support balance. Row = title, true span with peaks and "sei qui", meanings. First 3 groups open; on a
  phone a group is a page. Filters: valence, school, personal, rare. Conflict sentence in "dove". Hover lights the 3D.
- [x] 7.4 Desktop full screen: matrix who × where, click filters the tree. No Sankey. Remove the old flow code.

## 8. Observatory and 3D

- [x] 8.1 Move `body-sky.ts` layers to `components/sky/*` (`build`, `frame`, `picks`, `dispose`), same picture.
- [x] 8.2 New layers: magnetic (aurora by Kp; in the solar view wind particles and a magnetosphere, nose ∝ (v/400)^(−1/3)), light (Sun's arc, twilight, terminator), weather (mist, wind), clock (organ and planetary hours). Default on
  only when active (Kp ≥ 4, wind ≥ 500, flare ≥ M, weather fact). Short legend. `Visual.sky` is read by nobody: make it the layer key, with a test.
- [x] 8.3 `visuals.ts`: section and instrument per kind (test). Sections: moti, luna, luce e stagioni, campo magnetico, aria, risonanza, calendari, vita, fonti (today's page). Each instrument has its own drawing, value in words, last days,
  "perché conta", source, **Vedi nel 3D**. No data = "Non disponibile per questa data".

## 9. Correspondences and Dal diario

- [x] 9.1 Core `Correspondences` replaces `TrackRecord`. Two families, separate Benjamini–Hochberg: predictions (rule → codes on its nodes, only days after the prediction was registered), explorations (fact by rule+subject and by rule → every
  non-confounder code). Lags 0–2, max |d| (difference of means / sd). p by circular shifts of the in/out calendar (7…N−7, max 400), never shuffling days. ≥ 10 days, 3 in, 3 out, 2 episodes.
- [x] 9.2 Levels: Indizio (2 episodes, |d| ≥ .4, hits ≥ 75 %), Corrispondenza (≥ 3, q < .2), Solida (≥ 5, q < .05, same sign with |d| ≥ .2 on the last 40 % of days). Tests: noise ≤ 10 % with q < .05; a 2-episode block never above Indizio.
- [x] 9.3 `/diario/chi-ci-azzecca`: what happens to you, then schools (Wilson lower bound), in sentences; numbers closed; toggle without confounded days; detail with episodes and quotes.
- [x] 9.4 Suggestions: correspondences × facts active or within 14 days → "Possibile mal di testa" + when + event + "7 giorni su 9" + level, max 8. Saved before the window, scored after, marked if seen before writing.
- [x] 9.5 Tab Dal diario in Oggi with its own glance (`suggestions`) and honest empty states; a click lights node and event in the 3D. Mock: at least 3 suggestions visible now.
- [x] 9.6 Update `CLAUDE.md` and `docs/rules-and-events.md`; delete `TrackRecord`.

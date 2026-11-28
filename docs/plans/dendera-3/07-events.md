# Step 7 — Events screen

Pure logic in `core/events-model.ts` (no Angular imports), UI in `components/events/`. Data: `store.moment().events` (step 1 gives true spans and links) and `/upcoming`.

## A — model

```ts
export type Lens = 'chi' | 'dove' | 'quando' | 'scuola';
export interface Cause { key: string; fact: DEvent | null; label: string; kind: string; agents: string[]; readings: Meaning[]; weight: number; tier: number }
export interface Meaning { valence: Valence; column: string; zones: string[]; readings: DEvent[]; schools: string[]; weight: number }
export interface Group { key: string; name: string; icon: string; causes: Cause[]; tension: number; support: number; score: number }
export function causesOf(events: DEvent[]): Cause[];
export function groupsOf(causes: Cause[], lens: Lens, ctx: ModelContext): Group[];
export function matrixOf(causes: Cause[], ctx: ModelContext): MatrixCell[];
export function nowMatters(events: DEvent[], at: Date, max = 5): DEvent[];
```

**causesOf**: every fact is a cause; readings with `factIds` join the first fact present; the others are grouped by sorted `signalKeys` into a cause without a fact
(label = the reading's `title`). A reading belongs to one cause only.
**Meaning**: readings of a cause with the same valence and the same `column` of their first zone.
**weight** of a cause = max reading weight + 0.15 × (number of meanings − 1) + tier bonus (1: 1.0, 2: 0.6, 3: 0.3, 4: 0).

**agents** of an event: from `subjects` `body`, `transitBody`, `bodyA`, `bodyB` (comma lists split); if none, by kind:
`lunar-phase, lunar-distance, lunar-mansion, nakshatra, decumbiture-moon` → `moon`; `photoperiod, photoperiod-change, day-phase, solar-hour, uv` → `light`;
`geomagnetic, schumann, solar-wind, imf-bz, xray-flare` → `field`; `pressure, pressure-change, temperature, temperature-swing, humidity, muggy, dryness, wind, air-quality, pollen` → `air`;
`solar-term, organ-clock, ganzhi, planetary-hour` → `calendar`; `profection, dasha, septennial, jing-cycle` → `life`; `retrograde-count, cluster` → `sky`; `illness-day` → `body`; else `sky`.
With two agents (aspect), in lens *chi* the cause is listed under the **slower** one (order moon, sun, mercury, venus, mars, jupiter, saturn, uranus, neptune, pluto), and the row says "con Urano".

**columns** (matrix and *dove* order): node → column; nodes not listed use their `parent`, then `seat`, recursively:

| column | nodes |
|---|---|
| head | head brain eyes ears nose mouth ajna sahasrara |
| breath | throat shoulders lungs breath vishuddha zf-lung |
| heart | heart circulation anahata zf-heart zf-pericardium xue |
| digestion | stomach liver gut solar-plexus digestion manipura zf-spleen zf-stomach zf-liver zf-gallbladder zf-small-intestine zf-large-intestine zf-triple-burner |
| fluids | kidneys fluids lymph pelvis svadhisthana muladhara zf-kidney zf-bladder jinye jing |
| frame | skeleton muscles sinews skin |
| legs | legs thighs knees calves feet |
| vitality | nervous-system sleep vitality qi yin yang ida pingala sushumna |
| psyche | all of layers emotions, mind, temperament, spirits |
| life | layer domains |

(`hd-*` are keys of Human Design's correspondences, not body nodes: readings never land on them. This table was checked against every node used by the six schools: all resolve.)
Contract test (`FrontendContractTests`): every `BodyZones` node used by an active school resolves to a column (parse the table from `events-model.ts`).

**quando**: `peak` a peak within ±24 h; `starting` start within the last 10 % of the span or 3 days (smaller); `ending` same for the end; `background` the rest; `upcoming` from `/upcoming`.
**scuola**: a cause appears under each school that reads it; a last group `agree`: meanings with ≥ 2 schools of different `lineage` and same valence.
**Order** in every group and of groups: tier asc, then weight desc.
**nowMatters**: score = (peak within 24 h ? 3 : 0) + (frequency.once ? 3 : 0) + (tier === 1 ? 2 : tier === 2 ? 1 : 0) + (subjects.natalPoint ? 1 : 0); facts only; ≥ 3 points.

## B — UI

- `events-page.ts` at `/eventi?vista=chi&gruppo=…&valenza=…&scuola=…&soli=personali|rari&tutto=1`.
- Head: lens switch (`d-seg`), filter chips (phone: in the `controlli` sheet), count "53 fatti · 207 letture".
- **Adesso conta**: cards in a row (icon, title, one line: "culmine stasera", "una volta nella vita").
- `event-group.ts`: icon (planet via `bodyUrl`, otherwise glyph), name, sentence, balance, chevron. Sentence from texts with counts:
  `events.group.chi` "{name}: {n} cose, {top}" where `top` = the two columns with most weight. Balance = one bar, crimson left, malachite right, centre line; `aria-label` in words.
  7-day strength: 7 bars from `timeline` events already loaded (`TimelineState.years`) of that agent; hidden when not loaded.
- `cause-row.ts`: glyph, title, true span as a hairline with peaks and "sei qui" (log scale when > 60 days), frequency label, ★ when once; below, the meanings:
  "3 scuole · tensione · gola", a click opens the three readings (school glyph, name, why in one line) inline. Click on the title → `/eventi/<key>`.
- Open by default: the first 3 groups (desktop), none (phone: a group opens as a page with `gruppo`). "mostra altri 12".
- **dove**: a group with both valences shows the conflict sentence `events.conflict` "{bad} la irrita, {good} la calma" built from the strongest cause of each side.
- Hover/focus of a row lights its nodes and ribbon in the 3D (`selectedEvent` preview; pass through `Store.preview` signal, 120 ms delay).
- `events-matrix.ts`, only with `?pieno=1` and ≥ 1100 px: grid agents × columns; cell = circle, area ∝ weight, colour by prevailing valence, split disc when
  both > 30 %; row/column headers clickable; selecting filters the tree at its right (URL `gruppo`, `colonna`). Keyboard: arrows move, Enter selects; a `<table>` in the DOM.

Delete: tiers/flow code of `home.ts`, `Upcoming` block (moved to *quando*), unused styles and i18n keys.

## Acceptance

On the real instant: no reading appears twice in one lens except *scuola*; sum of readings shown (with `tutto=1`) = total; 4 lenses, filters and groups survive reload and Back;
"Adesso conta" has 0–5 items; matrix and tree agree; on a phone never more than one indentation; first render < 100 ms for 260 events (memoize `causesOf` with `computed`).

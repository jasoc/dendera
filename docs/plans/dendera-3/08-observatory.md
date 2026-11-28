# Step 8 — 3D layers and the new observatory

## A — split `body-sky.ts` first (no visible change)

`components/sky/`: `sky-frame.ts` (geometry: `dir`, `equToHor`, `eclToHor`, `eclPoint`, `compact`, constants), `sky-kit.ts` (`line`, `sprite`, `textTexture`, `glowTexture`, `clear`),
and one file per layer implementing

```ts
export interface SkyLayer {
  readonly key: SkyOverlay; readonly sky: boolean;      // sky = fades out in the solar view
  readonly group: THREE.Group;
  build(ctx: SkyContext): void;                          // on a new moment / selection
  frame?(dt: number, time: number, morph: number): void;
  picks?(): Pick[];
  dispose(): void;
}
export interface SkyContext { moment: Moment | null; event: DEvent | null; node: string | null; frame: SkyFrame; kit: SkyKit; store: Store; i18n: I18n }
```

Layers: horizon, ecliptic, stars, constellations, equator, hd, influences (ribbons), nodes, solar rings, bodies, figure. `BodySky` keeps camera, gestures, picking, loop, overlay list.
Move code, do not rewrite it. Take screenshots before and after (Paride or the browser tool) at: opening, close-up, solar view, event selected. Stop and ask for a check before part B.

## B — new layers

Overlay keys `magnetic`, `light`, `weather`, `clock`. Default on only when active (below); the user's choice, once made, wins (store `touched` keys with the overlays).

| layer | on when | sky view | solar view |
|---|---|---|---|
| magnetic | Kp ≥ 4 or wind ≥ 500 km/s or flare ≥ M | aurora curtains: 3 vertical shader ribbons on the north horizon, height and colour by Kp: <4 malachite faint, 4 malachite, 5–6 gold, ≥7 crimson | 400 particles (one `THREE.Points`) from Sun to Earth, speed ∝ wind (400 km/s = 1); magnetosphere = 10 field lines (dipole `r = L·sin²θ`) stretched away from the Sun; nose distance `R = R0·(v/400)^(−1/3)` (convenzione dello strumento: speed only); colour by Kp; Bz south → the nose lines open |
| light | always available, off | the Sun's arc of the day (altitude from declination and latitude, 64 points), sunrise/sunset/noon ticks, twilight bands at −6/−12/−18° | Earth's icon gets a terminator and its tilted axis |
| weather | pressure-swing, humid-air, wind ≥ 30 km/h | mist plane near the ground (alpha from humidity 60–100 %), wind streaks (direction unknown: west→east, said in the legend), slow breath of the mist scale with pressure change | – |
| clock | off | two rings at the feet: 12 organ hours (lit = now), 24 planetary hours with the ruler's icon | – |

Flare ≥ C5: the Sun's sprite flashes every 6 s, size by class. All shaders small; total added draw calls ≤ 25; measure fps and report.
Legend: a chip for each active new layer with one sentence (`sky.legend.*`): "Aurora: segno di una tempesta (Kp 6). Da qui non si vedrebbe." Missing data → layer absent, chip "dato non disponibile".
`Visual.sky` becomes `Visual.layer: SkyOverlay | 'bodies' | 'none'`; contract test: every value has a file in `components/sky/`.

## C — observatory

`core/visuals.ts`: each kind gets `section` and `instrument`. The test regex wants `'kind': { lane:` first: append the new fields after. Assign:

| section (`/osservatorio/:section`) | instrument → kinds |
|---|---|
| `moti` | orrery: placement, sidereal-placement · speeds: retrograde, station, slow-motion, retrograde-count · aspects: sky-aspect, transit-aspect · dignities: dignity, decan, fixed-star |
| `luna` | phase: lunar-phase, eclipse · distance: lunar-distance · mansions: lunar-mansion, nakshatra · onset: decumbiture-moon, illness-day |
| `luce` | globe: day-phase · daylight: photoperiod, photoperiod-change · uv: uv · sunclock: solar-hour |
| `campo` | shield: geomagnetic, solar-wind, imf-bz · flares: xray-flare |
| `aria` | barograph: pressure, pressure-change · thermo: temperature, temperature-swing · damp: humidity, muggy, dryness · wind: wind · particles: air-quality, pollen |
| `risonanza` | string: schumann |
| `calendari` | organs: organ-clock · hours: planetary-hour · terms: solar-term · pillars: ganzhi · mandala: hd-gate |
| `vita` | rings: profection, dasha, septennial, jing-cycle |
| `fonti` | sources: coverage, licences, facts with their why (the old page's content) |

Contract test: every kind has a section and an instrument; every instrument has a component file `components/instruments/<instrument>.ts`.

Each instrument is a standalone component with inputs `{ moment, tracks, at }`, SVG (canvas for `particles`, `string`, `shield`), and the same frame `instrument-frame.ts`: title, value in words,
drawing, last 7 days sparkline, "perché conta" (`instrument.<id>.why`, one or two sentences you write in the project's tone), source line (primary/derived), **Vedi nel 3D** (turns the layer on, goes to `/cielo`).
Data: `store.moment()` plus `GET /timeline?from=at−7d&to=at+2d` once per page (signal, shared). A kind with no data at that date: frame with "Non disponibile per questa data", never an empty drawing.

Drawings (what must be true, the look is yours within the tokens): **orrery** real heliocentric directions, rank radii, playable ±60 days; **speeds** one row per planet, bar around zero scaled by its mean speed, station
knots; **phase** true terminator from the phase angle; **distance** Moon disc size from km (356–407 thousand); **globe** orthographic Earth from `earth-land.ts`, sub-solar point from the Sun's declination and
sidereal time, night shaded, three twilights, the person's place; **daylight** year curve with today and solstices; **barograph** 7-day line with the 24 h change as a needle; **shield** the solar view in 2D; **organs** 24 h dial in **solar time**;
**terms** 24-slice wheel; **mandala** 64 gates ring with today's bodies and the natal gates; **rings** age as concentric arcs.

Page: desktop = section list at the left, instruments in a grid; phone = section chips on top (scroll), one column. `/osservatorio` shows all the sections' main instrument as a dashboard; each opens its own page.

## Acceptance

Screens identical after part A; each kind visible in an instrument at now; 1990-01-01 works (missing sources said); Kp forced to 7 in dev (`?debugKp=7`, only `ngDevMode`) shows aurora and shield red; layers toggle and fade; reduced motion still.

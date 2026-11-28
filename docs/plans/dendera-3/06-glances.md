# Step 6 — Levels and the glance board

## A — levels (backend)

`Dendera.Core/Events/Periods.cs`, pure: `record Period(string Kind, string Subject, DateTimeOffset From, DateTimeOffset To)` and

| kind | subject | From–To (person's time zone) |
|---|---|---|
| day | `yyyy-MM-dd` | midnight to midnight |
| week | Monday `yyyy-MM-dd` | 7 days |
| month | `yyyy-MM` | calendar month |
| year | `yyyy` | calendar year |
| chapter | `1`, `2`, … | between Saturn's quarters |
| self | `self` | birth to birth + 90 y |

`Parse(kind, subject)`, `Of(kind, instant)`, `Next/Previous`. **Chapters**: `Chapters.Of(IEphemeris, natalSaturnLongitude, birth)`: scan Saturn every 5 days over 90 years; for
each target (natal + 0°, 90°, 180°, 270°, in the order they are met) the **first** crossing, found by bisection to 1 h, at least 5 years after the previous
boundary (skips the second and third retrograde pass). Chapter 1 starts at birth. Cache in `Views` (`chapters:{ScanKey}`, 3650 d). Test: about 12–13
chapters, each 5–9 years; the 4th boundary is the Saturn return at 28–30.

`GlanceService.InputAsync(kind, subject)`:

| kind | events from | filter | max | step |
|---|---|---|---|---|
| day | `ComputeAsync` | tier ≥ 3, not in a story (as today) | 14 | 1 h |
| week | `ComputeAsync` | peaks or start/end inside | 14 | 3 h |
| month | `ComputeAsync` | facts: tier ≤ 3 with a peak, start or end inside; top readings 6 | 16 | 6 h |
| year | cached year view | tier ≤ 2, plus eclipses, stations, profection, retrogrades of Mercury/Venus/Mars | 18 | – |
| chapter | life events | tier 1, plus tier 2 ≥ 180 days | 18 | – |
| self | life events + natal | see below | 20 | – |

- **Life events**: `FrequencyService` keeps, besides counts, the facts that `Hierarchy.Rank` puts in tiers 1–2 (after the table is ready) as
  `List<LifeEvent>(EventRef, Subjects, Rule, Kind, Tier, Score)` in `Views` (`life:{ScanKey}:{rulesHash}`). Bump the `freq:life` key so it is computed once.
- **self** payload: natal points with sign and house, Human Design centres/gates and type facts already available, ten rarest life events (past and future,
  with ages), current chapter, confirmed correspondences (empty until step 9). Its valid ids are synthetic: `natal:<point>`, `hd:<center>`, `life:<key>`.
- **context**: each payload gets `alreadyTold: [headlines of the levels above]`, not part of `Inputs`.
- Prompts `month.md, year.md, chapter.md, self.md` (write in the style of `week.md`): month ≤ 3 paragraphs, year 4 with the months in words, chapter 4 with
  ages, self 5 (one per active school that has something to say, plus one that ties them). All: headline ≤ 25 words, "non ripetere `alreadyTold`".
- Scheduler `EnsureAsync`: day window; week (next from Sunday); month (next from the 28th); year (next from December 1); chapter; self. Top-down.
- `GET /profiles/{id}/glances/board?at=` → for each level: period, title, previous/next subject, latest version or null; and the stories. DB only + periods.

## B — path of a planet

`GET /api/ephemeris/path?body=saturn&from&to&n=160` (no profile): `{ body, samples: [{ t, lon, lat, speed, hx, hy, ex, ey }] }`: apparent longitude/latitude/speed from
`IEphemeris.Position`, heliocentric ecliptic x,y of the body and of the Earth from `Helio`. Clamp n 16–400, span ≤ 40 years, cache in memory 1 h.

## C — UI (`components/glance/`)

- `glance-board.ts`: the `/oggi` place. Container query layout (it lives in a resizable panel): ≥ 900 px: day card 2/3, the other five in a column 1/3; ≥ 560: day
  full width, the five in a row that scrolls with snap; phone: day, then a horizontal strip of five, then stories.
- `period-card.ts` (`level`, `period`, `version`): small icon animation, level name, headline; open at `/oggi/<level>/<subject>` as a full page of the panel with
  ‹ ›, title, paragraphs, "da annotare", cited events as chips (the cites → event `key`), `version-picker`.
- `level-icon.ts`, SVG 44 px, one per level, 6–10 s loops: day = Sun travelling an arc; week = seven beads, today's lit; month = Moon through 8 phases (path
  morph by two arcs); year = zodiac ring with the Sun's point; chapter = Saturn (bodyUrl) with a ring filling by quarters; self = the person's figure
  (`figureFor`) small, with three stars.
- Without a text: the static headline ("3 cose oggi, una rara"), the three top event chips, **Scrivi** (or "Configura il narratore").
- `story-card.ts`: `mini-orbit` left (160 px; on a phone above, 120 px), text right, below a span line with peaks and "sei qui"; click → `/oggi/storia/:id`
  (same drawing large, members as a list).

### `mini-orbit.ts`

Inputs `scene`, `body`, `bodyB?`, `from`, `to`, `natal?` (longitude), `peaks`. Data from `api.path`. `requestAnimationFrame` only while visible (`IntersectionObserver`),
12 s per cycle, ease in-out, pause on hover; reduced motion: static, the planet at today.

| scene | drawing |
|---|---|
| `loop` | unwrap longitudes; x = lon − mean, y = lat exaggerated so that the height is 35 % of the width; the path as a thin line, retrograde part brighter; the planet icon travels; natal point = gold gem with a vertical hairline; a spark at each peak |
| `orbit` | from above: Sun at the centre, Earth's and the planet's orbit (real directions, radii by rank so both fit), line of sight Earth→planet extended to a dotted zodiac arc where its end moves back during retrogradation |
| `pair` | two planets on an arc, the angle between them drawn and labelled, closing to exact |
| `eclipse` | Sun, Moon passing, cone of shadow |
| `phase` | Moon disc through its phases |
| `crowd` | the planets in a row, the retrograde ones swaying back |

`core/visuals.ts`: `export const STORY_SCENES: Record<string, Scene>` by observatory rule: `station: 'loop', retrograde: 'orbit', transit: 'loop', ingress: 'loop', 'sky-aspect': 'pair', eclipse: 'eclipse',
'full-moon': 'phase', 'new-moon': 'phase', perigee: 'phase', 'stations-cluster': 'crowd', 'retrograde-crowd': 'crowd', 'fixed-star': 'loop'`. Contract test: every observatory rule that is not in `Themes.Background`
and can reach tier ≤ 2 (the list above) has a scene. The story's scene = the one of its highest-score member.

Motion: cards enter once (fade + 8 px, 40 ms stagger), nothing else moves but the drawings.

## D — mock narrations (`what=narrations` of step 3's `MockData`)

For every level and the top 3 stories: 3 versions, trigger `mock`, model `mock`, realistic Italian text, inputs taken from the real events; the day's last version has one
input shifted 12 h and one invented (→ stale with two reasons); the week's is fresh. Never overwrite a real document: if real versions
exist, add the mock ones **before** them in number? No: skip that document and report it.

## Acceptance

Six levels open by URL, ‹ › work across month/year ends; the board makes no model call by itself; fresh, stale and "è andata diversamente" visible with mock data; every story has a moving
drawing whose loop matches the timeline (check Saturn's retrograde dates); 60 fps with 6 stories; phone layout without horizontal page scroll.

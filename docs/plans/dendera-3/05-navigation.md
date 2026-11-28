# Step 5 — Shell, routes, breadcrumb, phone

## A — one route for the shell, no nested outlets

Do **not** use child routes with `<router-outlet>` inside the kept-alive page: Angular re-attaches the old child tree. Instead one route
with a custom matcher, and the page reads the URL itself.

```ts
// app.routes.ts
export const shellMatcher: UrlMatcher = (s) => (['cielo', 'corpo', 'oggi', 'eventi', 'tempo'].includes(s[0]?.path ?? '') ? { consumed: s } : null);
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'oggi' },
  { matcher: shellMatcher, data: { keep: 'home' }, loadComponent: () => import('./pages/home').then((m) => m.Home), title: 'Dendera' },
  { path: 'osservatorio', …}, { path: 'osservatorio/:section', …}, { path: 'osservatorio/:section/:instrument', …},
  { path: 'scuole', …}, { path: 'scuole/:id', …}, { path: 'scuole/:id/:rule', …},
  { path: 'diario', …}, { path: 'diario/chi-ci-azzecca', …}, { path: 'diario/chi-ci-azzecca/:id', …}, { path: 'diario/:date', …},
  { path: 'profilo', …}, { path: 'profilo/:section', …}, debug routes, { path: '**', redirectTo: 'oggi' },
];
```

`KeepHome.isHome` → `route.routeConfig?.data?.['keep'] === 'home'`. Keep all query params on redirects.
`chi-ci-azzecca` before `:date`.

## B — `core/nav.ts`

```ts
export type PlaceId = 'sky' | 'body' | 'today' | 'glance' | 'story' | 'hints' | 'hint' | 'events' | 'event' | 'time' | 'journal' | 'journalDay' | 'record'
  | 'observatory' | 'instrument' | 'schools' | 'school' | 'rule' | 'profile' | 'debug';
export interface Crumb { key?: string; text?: string; url: string }          // key = i18n, text = data
export interface Place { id: PlaceId; params: Record<string, string>; query: Record<string, string>; root: 'sky'|'today'|'events'|'time'|'more' }
export function parsePlace(url: string): Place;                               // pure, total: unknown → today
@Injectable({ providedIn: 'root' }) export class Nav {
  readonly place: Signal<Place>;                                              // from Router NavigationEnd
  readonly crumbs: Signal<Crumb[]>;
  setTitle(url: string, text: string): void;                                  // a page names its last crumb when its data arrives
  go(url: string): void;                                                      // push, keeps t
  adjust(query: Record<string, string | null>): void;                         // replaceUrl, merges the query
  openSheet(name: string): void; closeSheet(): void; readonly sheet: Signal<string | null>;
}
```

- URLs: the table in `dendera-3.md` §9. `/oggi/<level>/<subject>`; levels `giorno settimana mese anno capitolo io`.
- `t`: `Store.at` ⇄ `?t=` (ISO minutes, UTC). Reading the URL sets `Store.at`; changing `Store.at` calls `adjust({t})` (replace). Guard against the loop:
  compare minute values before writing. Every `go` keeps `t`.
- Sheets: `openSheet` pushes `?foglio=date`; `closeSheet` = `history.back()` if the current entry has it, otherwise `adjust({foglio: null})`. So Back closes it.
- **Push** = `go`. **Replace** = `adjust`: filters, lens, timeline window (debounced 400 ms), playback, version `v`.
- Scroll: `Nav` keeps `Map<url, number>` per scroll container registered with a directive `[appKeepScroll]="place url"`.

Crumbs: root name, then the levels: `Oggi › Novembre 2026`, `Eventi › Saturno › Saturno opposto alla Luna`, `Osservatorio › Luna › Fase`, `Diario › 12 ott 2026`.

## C — Home

- `tab`, `selection`, `openCard`, `full`, `view` signals are **derived** from `nav.place()`; actions call `nav.go`.
  `open({type:'event', event})` → `/eventi/<event.key>`; node → `/corpo/<id>`; planet/star/hd → `/cielo/<id>`.
- Full screen of a section: `?pieno=1` (replace).
- The detail (`app-detail`) is rendered by the places `event`, `body`, `sky` with a param. The "Selezione" tab is deleted.
- An event opened by link: find it in the loaded events by `key`; otherwise `GET /profiles/{id}/events/{key}` (new endpoint: anchor date from the
  key ± 3 days, `ComputeAsync` step 1 h, match `EventMatch.Hash`, nearest anchor; 404 localized → "Questo evento non c'è più").
- The 3D stays mounted always; on a phone it is visible in `sky`/`body` places, elsewhere it is paused (`canvas` hidden → the render loop must stop:
  add an input `active` to `app-body-sky`; when false skip `render`).

## D — breadcrumb (`components/breadcrumb.ts`)

`<nav aria-label>` with `<a>`; desktop: under the topbar, over the panel, 32 px. On a phone with more than 2 crumbs: first, `…` (opens a menu with the middle ones),
last. Last crumb ellipsised, `aria-current="page"`. Never wraps.

## E — phone (≤ 820 px everywhere; remove the 760/900 breakpoints)

Delete on a phone: `.m-switch`, panel `.tabs`, every `.sec-head`, the fixed instant pill, the topbar, `.schools-btn`, timeline toolbar, sky buttons.

- `components/phone-top.ts`: 40 px + safe area, opaque `--bg`: breadcrumb left, date chip right ("gio 28 nov" / "adesso").
- `components/phone-bar.ts`: 56 px + safe area, 5 `<a>`: Cielo (`orbit`), Oggi (`auto_awesome`), Eventi (`hub`), Tempo (`timeline`), Altro (`more_vert`), label 11 px.
  Tap on the current root → its root URL, again → scroll to top. Altro = `openSheet('altro')`; when the place's root is `more`, the 5th slot shows that page.
- `components/sheet.ts`: bottom sheet (cdk overlay or a fixed element), handle, max 85 dvh, drag down or backdrop or Back closes, focus trapped, `Esc`.
  Sheets: `altro` (grid: Diario, Dal diario, Osservatorio, Scuole, Profilo), `data` (picker, time, ±1 day, playback and speed, adesso, missing sources: reuse
  the body of `instant-pill.ts` as a component `instant-controls`), `controlli` (what the page registers: `Nav.controls` TemplateRef signal), `strati` (3D overlays).
- `components/fab.ts`: one floating button (48 px, above the bar, right) when the page registers controls.
- Panels: `position: absolute; inset: 0` between the two bars; no margin, border, radius, gap. Text padding 16 px. Desktop `?pieno=1` the same.
- 3D gestures ignore `pointerdown` within 16 px of the left and right edges.
- `dvh`, `env(safe-area-inset-*)`, `overscroll-behavior: contain`, no horizontal page scroll at 320 px.

## F — desktop

Topbar as today. Panel tabs are links: Oggi, Dal diario (from step 9; hide until then), Eventi, Tempo.

## Tests / acceptance

1. `NavContractTests` (Core.Tests, reads `nav.ts`): every `PlaceId` has a crumb key in `it.json`.
2. Open each URL of the table in a new tab: the right screen, no console errors, production build included (the API falls back to `index.html`).
3. Oggi → card → event chip → event → school rule → Back ×4 → Oggi, same scroll. Forward works too.
4. A sheet open + Back = closed, same page. 5. `?t=2031-05-01T10:00Z` shared in another tab shows that instant.
6. Phone: exactly two bars on every page; panels touch the edges; nothing under the notch. 7. Grep: no `matchMedia`/breakpoint other than 820.

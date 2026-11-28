# Step 2 — Timeline

Files: `components/timeline.ts`, `pages/home.ts` (the `<app-timeline>` tag), `public/i18n/it.json`. Read the whole `timeline.ts` first.

## A — remove the jumps

1. **Root cause**: `[at]="store.instant()"` gives a new `Date` at every change detection. In `timeline.ts` change the input to
   `readonly at = input<Date | null>(null)` (null = now); in `home.ts` pass `[at]="store.at()"`. Replace every
   `this.at().getTime()` with `this.atTime()`: `private atTime() { return this.at()?.getTime() ?? Date.now(); }`.
   Now must still move on screen: `setInterval(() => this.draw(), 60_000)`, cleared in `ngOnDestroy`.
   Check the other users of `store.instant()` in templates of `home.ts` (`dayLabel` is a computed: fine).
2. Delete the effect commented "The view belongs to the timeline; it follows the instant only when the instant leaves it".
3. Add `(pointercancel)="cancel($event)"` and `(lostpointercapture)="cancel($event)"` on the canvas:
   ```ts
   protected cancel(e: PointerEvent): void {
     this.pinch.delete(e.pointerId);
     if (this.pinch.size < 2) this.pinchStart = null;
     this.drag = null; this.brush = null; this.press = null;
   }
   ```
   In `up`, do not rely on `lostpointercapture` having run: it fires after `pointerup`. After a pinch, when one finger remains,
   start a new `drag` from that finger's position, so nothing leaps.
4. `zoomTo(days)`: keep the centre. `const c = (view.from + view.to) / 2; view = { from: c − days/2, to: c + days/2 }`.
5. Pinch: the time under the midpoint of the two fingers stays under it (store `tMid` at pinch start from the midpoint's x; then
   `from = tMid − r·span`, `r` = the midpoint's current position in the plot). Needs the x of both fingers relative to the canvas.
6. **Vertical stability**. Rows change number while panning, so the canvas height changes and the page jumps.
   - `private frozen: Map<string, number> | null`: set at the start of a gesture (first move that pans or zooms, first wheel)
     to block id → height of the last render. While set, `render()` uses the frozen height for known blocks, and keeps a known
     block that has no events now (empty). Cleared when the view settles (inside the `emitWindow` callback).
   - At settling: remember the block under the pointer (or the first visible one) and its offset from the viewport top; after the
     new layout set `scrollTop` so that it stays.
7. Nothing else may assign `this.view`. Allowed: `pan`, `zoomTo`, `goToday`, `reveal`, drag, pinch, wheel, brush, and (step 5) a
   deep link. Put a comment on the field saying so.

## B — "Torna a qualcosa di visibile"

```ts
/** Keeps the zoom and brings back something to look at. */
protected reveal(): void
```

Targets, in time: the selected event (its first peak or start), the chosen instant, the nearest edge of each loaded year.
- If the plot shows **no loaded data** (no loaded year intersects the view): nearest target of all.
- Else if an event is selected and out of view: the event. Else if the instant is out of view: the instant.
- Else centre on the instant.
Centre it, `draw()`, `emitWindow(0)`. Then, if no open block intersects the viewport, scroll to the nearest open one.
Animate the move in 250 ms with `requestAnimationFrame` (no animation with reduced motion).

- Toolbar button (icon `my_location`, already loaded), always there: `timeline.reveal` "Torna a qualcosa di visibile".
- Floating pill on the plot when `needsReveal()`: no loaded data in view, or the instant out of view. An arrow (`chevron_left` /
  `chevron_right`) says where it is. `needsReveal` is a signal computed from `win()`, `loadedYears()` and `at()`.
- **Double click / double tap anywhere = `reveal()`**. Delete the body of `dbl` (both old behaviours), the `focusEvent` output and
  its use in `home.ts`.
- Single click on an event: `this.clickTimer = setTimeout(() => this.pick.emit(hit.event), 220)`; `dbl` clears it. Touch: the
  canvas has `touch-action: pan-y`, so double tap does not zoom the page and `dblclick` fires.

## C — the centre bar

A second canvas `#overlay` in `.tl-body`, absolute over `.tl-scroll`, size of the viewport, `pointer-events: none`, drawn at the
end of `render()` with `y − scrollTop`. Only this canvas holds the bar; do not draw it on the big one.

- `centerX = left + plotWidth / 2`; `centerT = timeAt(centerX)` (so the fisheye is respected).
- Vertical line, 1.5 px, azure (`#8fb3ee` until step 4, then the token), full height; a soft band of ±18 px at 6 % under it.
- **Planets**: for each `placement` track (Moon included, `north-node` excluded): `lonAt(track, centerT)`:
  binary search of the two samples around; `d = ((b − a + 540) % 360) − 180`; `lon = a + d × k`. If `centerT` is outside the samples,
  skip. `retro = d < 0`. Draw with `drawPlanet` / `drawMoon` (phase from the `lunar-phase` track at `centerT`, same
  interpolation on the circle) at `(centerX, Y(lon))`, radius 11 (9 on a phone). `Y` and the fold are the ones of the ephemeris: make
  `Y` a method `skyY(lon, sky)`.
- **Collisions**: sort by y; two closer than 20 px: shift them alternately left and right by 14 px and draw a 1 px lead to their
  true point. Deterministic: order by planet order, not by y, to choose the side, so they do not swap while scrolling.
- Retrograde: halo of the planet's colour and "℞" at the right.
- Natal crossing: |lon − natal| < 0.3° (folded) → an eight-ray spark (gold) on the natal line.
- Label on top: date (`i18n.date`), with the hour when the view is < 10 days; on the right a chip "Vai a questo giorno"
  (real HTML button over the canvas, `position: absolute; left: centerX`) which emits `setAt` with `centerT`. Hidden when `centerT`
  is within 12 h of the instant.
- Fixed copies: in the code that draws icons at `iconTimes()`, multiply their alpha by `smoothstep(20, 90, |x − centerX|)`.
- Curves: a dot on each curve at `centerT` with its value, 10 px, at the right of the bar.
- Event bars crossing `centerX`: drawn at full alpha, the others at 0.75.
- With the ephemeris row closed, the bar stays and only the planets go.

Performance: no new allocations per frame in loops over samples; panning a year must stay at 60 fps on desktop. The overlay is
redrawn on scroll too (`(scroll)="draw()"` already exists).

## D — texts

`timeline.reveal`, `timeline.goToDay` "Vai a questo giorno", `timeline.centerBar` "Al centro"; update `timeline.guideItem.*` (they
describe the double click and the instant). `timeline.ts` is drawn on canvas with `Inter` and `IBM Plex Mono`, which are not loaded:
replace with constants `UI = "'Space Grotesk', sans-serif"` and `MONO = "'JetBrains Mono', monospace"` at the top (step 4 makes them
tokens).

## Acceptance (check each by hand)

1. Pan to 2029: the year loads and the view **stays**. 2. Choose another date with the pill: the view stays, the pill "torna"
appears. 3. On a phone (or DevTools touch): scroll vertically, then drag horizontally: no leap. 4. Pinch: the point between the
fingers stays. 5. Panning never changes the vertical position. 6. Double click on empty space, on an event, on a closed row's area:
always `reveal`, never opens an event. 7. Single click opens an event after a blink. 8. Scrolling slowly, every planet rides its
own line, a retrograde goes back, Mercury and Venus near the Sun do not overlap. 9. Zoom buttons keep the centre.

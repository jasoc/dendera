# Plan 1 — Icon revamp (planets and Dendera's pack)

Read `CLAUDE.md` first. The working tree holds a lot of uncommitted work: build on it, never revert it, never commit.
Answer Paride in Italian.

## Goal

Redo the icons, studied and designed rather than improvised. Two steps with a **hard stop** between them:
first propose the icons as SVG, then (only after Paride approves) implement them everywhere.

## What Paride said

- Planets: no crooked lines. They must feel **round**. **Fewer lines, more minimal, with peculiar details** that tell
  each body apart at a glance.
- School and influence icons are nice, but: **more contrast and more shades of colour**, keeping the flat theme where
  roundness comes from the gradient.
- Icons **bigger** in the selection panel and in the signal and event cards.

Taste so far: flat iconography, soft shading, a darker edge, bright colours. He disliked: thick black ink on planets,
stubby sun rays, random blobs on Mars and Earth, bands that do not bend like on a real sphere.

## Where things are

- `src/frontend/src/app/core/sky-icons.ts`: planets and Moon, drawn on canvas (`drawPlanet`, `drawMoon`, `iconTexture`,
  `discRadius`, `onSphere`). Used by the 3D, the timeline and the selection panel.
- `src/frontend/src/app/core/glyphs.ts`: the pack, SVG strings keyed `school:` / `influence:` / `kind:` / `overlay:`
  (about 73), plus `glyphUrl`, `glyphImage`. `components/glyph.ts` is `<app-glyph>`.
- Used in `pages/home.ts`, `pages/observatory.ts`, `pages/schools.ts`, `components/detail-panel.ts`,
  `components/body-sky.ts` (layer bar), `components/timeline.ts` (`glyphAt`, `LANE_GLYPHS`).
- Colours: `core/visuals.ts` (`SCHOOL_COLORS`, `PLANET_COLORS`, kind colours).

## Step 1 — proposal (stop here)

- Write the rules of the set first: grid, light direction, gradient stops per colour (at least highlight, base, shade,
  edge), edge width, minimum readable size (14 px in the timeline).
- Planets and Moon as SVG: one peculiar detail or two each, true spherical geometry, no wavy or free-hand lines.
- Schools, influences, then kinds and overlays in the same language. Radial and linear gradients in each SVG.
- Make one preview sheet at large size and at real UI sizes, on the app's dark background, and send it with
  SendUserFile. Offer 2 variants for the planets and the schools. Render and look at it yourself before sending.
  (No system SVG renderer here: `@resvg/resvg-js` or `@napi-rs/canvas` installed in the scratchpad work.)
- Wait for approval.

## Step 2 — implementation

- One source of truth: SVG for planets and glyphs. Canvas and Three textures come from the same SVG (wait for images to
  load, then repaint). The Moon still shows its phase. Gradient ids must not collide.
- Keep `discRadius` right (the 3D's light shells depend on it).
- Bigger icons in the selection panel (title icon and rows) and in the signal and event cards.
- Remove the old drawing code that is no longer used.
- Update the icon paragraph of `CLAUDE.md`.

## Checks

`npx ng build` (Node from `src/frontend/.node-version` via nvm); `dotnet test` in `src/backend` (dotnet is in
`~/.dotnet`: set `PATH` and `DOTNET_ROOT`); restart with
`process-compose process restart api -U -u "${XDG_RUNTIME_DIR:-/tmp}/dendera-process-compose.sock"`.
UI text only through i18n. No generic global CSS classes.

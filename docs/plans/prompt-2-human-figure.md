# Plan 2 — The human figure (woman and man) and biological sex

Read `CLAUDE.md` first (the stance especially: judge ideas inside their traditions, no lectures). The working tree
holds a lot of uncommitted work: build on it, never revert it, never commit. Answer Paride in Italian.

## Goal

1. Choose, with Paride, a picture of a **man** and one of a **woman** for the 3D.
2. Profiles ask for **biological sex**; the figure follows it, and rules may use it.

Three phases, with a **stop for approval** after phase 1 and after the proposal of phase 3.

## What Paride wants

- Like the Vitruvian Man: **symmetric and minimal**, ancient / Egyptian in tone, a **physically beautiful but simple**
  man, and the woman to match (same hand, same style, same pose if possible).
- Free to use. Paintings, sculptures, reliefs, hieroglyphs, deities: anything.
- Tried and rejected: flat silhouette, constellation of lines, engraved Egyptian outline, hand-coded Egyptian figures
  and a hand-coded muscular man ("fa ridere"), Dürer's Adam. The Vitruvian Man, cut out and filled with colour, is
  "molto bello" but still does not convince. **Do not draw the figure by hand in code again.**
- He is drawing one himself too: keep the swap trivial.

## Biological sex

- Values: female, male, and a third for people **born** with sex characteristics that are neither: the Italian term is
  **intersessuale** (it is not "trans", which is about gender identity). Confirm the label with Paride. No gender field.
- The intersex option uses the female picture.
- Existing profiles have no value: ask for it in the profile page, never guess it. Say what the app shows until then.

## Phase 1 — research (stop here)

- Wikimedia Commons, Met Open Access, other museum open collections. Only public domain, CC0 or CC BY(-SA), and record
  author, licence and URL. Check resolution (at least ~2000 px tall), frontality, symmetry, whole body, clean background.
- Look for **pairs**. Ideas: Nut and Geb, Egyptian pair statues, canon-of-proportion grids, anatomical plates,
  Renaissance proportion studies (Dürer's man and woman), Greek and Egyptian sculpture.
- Send a labelled contact sheet with SendUserFile, with what each would need (cut-out, cloth, mirroring).
  Be honest about weak candidates. Commons rate-limits: wait between requests, generic User-Agent.
- Cut-out tools that worked: `rembg` (isnet-general-use) in a scratchpad venv for paintings; hand-traced polygons for
  line drawings.

## Phase 2 — figures in the 3D

- `src/frontend/src/app/components/body-sky.ts`: `drawFigure`, `FIGURE` (size, px per metre, axis, ground),
  `HEIGHTS`, `onFigure`, `UPRIGHT` → `ANCHORS`, `HD_CENTERS`. Current picture: `public/figure.webp`.
- One config per picture (file + placement + anchor mapping), so another drawing is a file and a few numbers.
- Check node alignment on a static preview for both. Record credits and licences in the repo, and show them in the app
  if the licence requires it.

## Phase 3 — sex in the data and in the rules

- `Profile` in `src/backend/Dendera.Api/Data/DenderaDb.cs`: new column, EF migration
  (`dotnet ef migrations add ...`, see `CLAUDE.md`), DTOs, profile fingerprint (cache keys), profile page, i18n.
- `Dendera.Core` stays pure: pass the value in.
- Research which active traditions really differ by sex, with sources (e.g. Neijing: cycles of 7 years for women and
  8 for men; left/right in tantric and Chinese sources; Ptolemy and Lilly on male and female nativities; menstrual
  cycle in chronobiology). Say what each school would do for an intersex profile.
- **Propose** the new signals and rules (with "why" paragraph and source, format in `docs/rules-and-events.md`),
  wait for approval, then implement with tests.

## Checks

`npx ng build` (Node via nvm, `.node-version`); `dotnet test` (`~/.dotnet`); restart with
`process-compose process restart api -U -u "${XDG_RUNTIME_DIR:-/tmp}/dendera-process-compose.sock"`.

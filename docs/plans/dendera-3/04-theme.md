# Step 4 — Theme "notte e terracotta" and font lab

## A — tokens (`src/styles.scss`)

Replace the `:root` colour block with:

```scss
--bg: #070b14; --bg-2: #0b1322;
--surface: rgba(16, 26, 46, 0.88); --surface-strong: #0e1728; --surface-solid: #101a2e; --surface-raised: #18253f;
--line: rgba(236, 222, 190, 0.10); --line-strong: rgba(236, 222, 190, 0.20); --line-gold: rgba(220, 185, 110, 0.45);
--white: #ffffff; --text: #f3efe6; --muted: #a7b0c2; --faint: #7c879c;
--azure: #8fb3ee; --azure-soft: rgba(143, 179, 238, 0.14);
--terracotta: #d4754f; --terracotta-ink: #1a0d07; --terracotta-soft: rgba(212, 117, 79, 0.16);
--gold: #dcb96e; --gold-soft: rgba(220, 185, 110, 0.14);
--malachite: #5fb48a; --ochre: #dfa055; --crimson: #f0616d; --lapis: #6c8fe0; --turquoise: #56b3a8;
--accent: var(--azure); --accent-ink: #07111f; --accent-soft: var(--azure-soft);
--primary: var(--terracotta); --primary-ink: var(--terracotta-ink);
--warn: var(--ochre); --danger: var(--crimson); --ok: var(--malachite);
```

- Delete `--isu`, `--isu-soft`, `--panel*`, `--hud-glass*`, `--violet`, `--marble`, `--carnelian`; replace their uses (grep each). `--isu-soft` →
  `--accent-soft`; selected tabs, "sei qui" and primary buttons → terracotta.
- M3: `mat.theme` with `primary: mat.$azure-palette, tertiary: mat.$orange-palette`, `plain-family`/`brand-family` = `var(--font-ui)` / `var(--font-title)`
  (if the mixin refuses a variable, override `--mat-sys-*-font` in `:root`). Then `mat.theme-overrides` for `primary`, `on-primary`, `surface`,
  `on-surface`, `outline` with the tokens.
- `core/visuals.ts`: `VALENCE_COLORS.tension = '#f0616d'`; every `#d0643f` used for tension/retrograde → `#f0616d`; keep school colours except
  any equal to terracotta.
- `index.html` `theme-color` and `manifest.webmanifest` colours = `#070b14`.
- `--faint` never on `--surface-raised` for text (4.2 < 4.5).

`core/theme.ts`: `theme(name)` reads a CSS variable once from `document.documentElement` and caches it (`resetTheme()` for the lab); `font('ui'|'title'|'mono', px, weight)`
returns a canvas font string. Replace the literal colours in `timeline.ts` (18) and `body-sky.ts` (42) and every canvas font.
Do **not** touch the materials of `icon-paint.ts`, `sky-icons.ts`.

## B — ornament

Two global classes, pure CSS, used only on page titles and section heads:

- `.d-etched`: title with a 1 px gold hairline below, broken in the middle by a 6 px rotated square, 36 tiny ticks (decans) as a
  `repeating-linear-gradient` mask. No images.
- `.d-corners`: four 14 px gold corner lines made with `background` gradients on the element (8 layers), never with extra markup.

Use white (`--white`) only for the selected title and for numbers. No glow, no blur, no gradients on surfaces.
It is our own drawing: no logos, symbols or fonts taken from any game.

## C — font lab, `/debug/tema` (development only, `ngDevMode` like `/debug/icone`)

`pages/debug-theme.ts`. Labels in plain Italian, not i18n (it is a tool). Add it to the debug entry of `app.ts` (two links).

State per slot (`title`, `body`): `{ family, weight, size, spacing, line, transform, axes: Record<string, number>, features: string[], effect }`.
Combos A–D, saved in `sessionStorage` (`dendera.debug.theme`), try/catch.

**Loading a family** (`loadFamily(name)`), name = text or a link from fonts.google.com (extract `family=` or `/specimen/<Name>`):

1. fetch `https://fonts.googleapis.com/css2?family=<Name+With+Plus>:wght@100..900&display=swap`; on 400 try
   `:wght@300;400;500;600;700`, then each of `400`, `500`, `600`, `700` alone to learn which exist; then `?family=<Name>`.
   All fail → "Font non trovato".
2. Insert the CSS in a `<style data-font>`; `await document.fonts.load('400 20px "<Name>"', 'àèé')`.
3. Glyph check: for each of `àèéìòùÀÈ0123456789°′"–…`: draw its width on a canvas with `"<Name>", monospace` and with `"<Name>", serif`; equal
   widths in both and different from both fallbacks alone → present. List the missing ones.

**Effects** (title only): `piano`, `inciso` (`text-shadow: 0 1px 0 rgba(255,255,255,.12), 0 -1px 0 rgba(0,0,0,.6)`), `intarsio d'oro` (linear gradient
`#f4e3b4 → #dcb96e → #a9803a`, `background-clip: text; color: transparent`), `contorno` (`-webkit-text-stroke: 1px var(--gold); color: transparent`),
`maiuscoletto largo` (`font-variant-caps: all-small-caps; letter-spacing: .14em`).

**Sample** (a real mirror of the app, scoped): page title, kicker, glance card with headline and two paragraphs, story card, event row,
journal paragraph of 120 words, timeline labels (canvas), numbers, buttons, chips; at 390 px and at full width. One to four combos side by side.

**Buttons**: "Prova in tutta l'app" (sets `--font-ui`, `--font-title`, `--font-display` and the title effect variables on `document.documentElement`
until reload, then `resetTheme()`), "Ripristina", "Esporta" (copies SCSS tokens, the `<link>` for `index.html` and the axes), "Aggiungi ai preferiti".

Shortlist chips. Titles: Marcellus, Cinzel, Forum, Philosopher, Aboreto, Julius Sans One, Tenor Sans, Michroma, Syncopate, Federo.
Paragraphs: Alegreya Sans, Commissioner, Figtree, Sora, Outfit, Mulish, Spectral, Source Sans 3.
Keep the current fonts as the app's default until Paride chooses.

To make title effects possible app-wide, `.d-title` and card headlines use `letter-spacing: var(--title-spacing, -0.01em); text-transform: var(--title-case, none); font-feature-settings: var(--title-features, normal)`.

## Acceptance

`grep -rn "7fe3ea\|--isu\|--marble\|hud-glass" src` finds nothing; contrast of text on every surface ≥ 4.5 (write the table in your report);
tension is crimson everywhere (3D, timeline, rows); typing `Marcellus` in the lab changes the sample; a wrong name says so; the production
build does not contain `debug-theme` (check the output of `ng build`).

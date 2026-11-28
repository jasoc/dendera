# Plan 3 — Timeline: fixed order of the rows

Read `CLAUDE.md` first. The working tree holds a lot of uncommitted work: build on it, never revert it, never commit.
Answer Paride in Italian.

## What Paride wants

- Rows can **no longer be moved**.
- Rows with a **custom drawing** are all at the top, starting with the **ephemeris** and the **lunar cycle**.
- Rows with very many chips go **last** and are **collapsed by default**.

## Where

`src/frontend/src/app/components/timeline.ts`:

- blocks built in `render()` (`FACT_LANES`, school lanes, `CURVES`, `sky`, `journal`);
- drag to reorder: `order`, `reorder`, `blockOrder`, the "⋮⋮" handle, the drop line;
- collapse and expand: `collapsed`, `expanded`, `ROWS_COLLAPSED`, `collapseAll`, `resetLayout`;
- saved layout in `localStorage` under `dendera.timeline.layout`.

## Do

1. Remove reordering completely (handle, drop line, state, saved `order`). Keep click to collapse and "+N".
2. Fixed order:
   1. ephemeris, then lunar cycle (`curve:lunar-phase`);
   2. the other rows with their own drawing (curves; journal marks);
   3. chip/bar rows, from the least crowded to the most.
3. "Very many" needs a rule that does not jump while panning: count the events of the loaded data, look at real
   numbers, pick a threshold or a fixed list, and tell Paride which rows end up where. Those rows start collapsed.
4. A row the user opens or closes stays so. Old saved layouts must not keep the old order or hide the new defaults
   (version the key or ignore the old fields).
5. Check "Reimposta", "Comprimi tutto", "Espandi tutto", and the guide texts in `public/i18n/it.json` that mention
   dragging rows.
6. `FACT_LANES` has a lane key `sky` that collides with the ephemeris block id `sky`: fix it.

The timeline lives in the "Tempo" tab (`pages/home.ts`) and has a full-screen view: check both.

## Checks

`npx ng build` (Node via nvm, `.node-version`); `dotnet test` in `src/backend` (`~/.dotnet`); restart with
`process-compose process restart api -U -u "${XDG_RUNTIME_DIR:-/tmp}/dendera-process-compose.sock"`.
Then ask Paride for a screenshot. UI text only through i18n.

# Dendera 3 — instructions for whoever builds it

You start from an empty chat. Read, in this order: `CLAUDE.md`, `docs/plans/dendera-3.md` (what and why), this file (how),
then **only the file of the step you are asked to do**. One step per chat. Answer Paride in Italian, simply.

| File | Step | Needs |
|---|---|---|
| `01-identity-and-versions.md` | events with a stable identity, true spans, links; versioned narrations | – |
| `02-timeline.md` | no jumps, centre bar, "Torna a qualcosa di visibile" | – |
| `03-journal.md` | text, parameters, extraction, mock data | 1 |
| `04-theme.md` | tokens, font lab | – |
| `05-navigation.md` | routes, breadcrumb, phone | 1, 4 |
| `06-glances.md` | levels, cards, stories drawn | 1, 5 |
| `07-events.md` | events screen | 1, 5 |
| `08-observatory.md` | 3D layers, observatory | 4, 5 |
| `09-correspondences.md` | record page, Dal diario, suggestions | 3, 5, 6 |

## Rules (breaking one = the step is not done)

1. **Never** `git commit`, `git push`, `git checkout`, `git stash`, `git reset`. The working tree may hold uncommitted work:
   build on it.
2. **The database is rebuilt from zero** (Paride, 2026-11-28): write **no** data migration, no compatibility code, no "legacy" rows.
   Schema changes happen only in steps **1 and 3**, each time by flattening the migrations (commands below). Deleting the old
   `dendera.db` is Paride's move, not yours: when the schema is ready, stop and ask for it, saying that the profile and the
   narrator's settings and key must be entered again. Never delete it yourself, and make a backup first:
   `mkdir -p ~/dendera-backups && python3 -c "import sqlite3,os;a=sqlite3.connect('src/backend/Dendera.Api/dendera.db');b=sqlite3.connect(os.path.expanduser('~/dendera-backups/before-stepN.db'));a.backup(b)"`.
3. Never call the real model while developing: it costs money. Tests use a fake HTTP handler; the UI is checked with mock
   data (`03-journal.md`, part E). Never print the narrator key.
4. Code, comments, identifiers: English. Everything the user reads: Italian, through i18n. Backend texts:
   `src/backend/locales/it/*.json` and `rules/*.it.json` (read with `Localizer.T(key, args)`). Frontend texts:
   `src/frontend/public/i18n/it.json` (read with the `t` pipe or `I18n.t`). The debug pages are the only exception.
5. `Dendera.Core` is pure: no clock, network, DB, `DateTime.Now`. Time comes in as a parameter. Randomness is seeded.
6. Angular 22, standalone, `OnPush`, **zoneless**: state that changes after an `await` must be a `signal`.
   Use `input()`, `output()`, `computed()`, `effect()`, `@if/@for/@switch`. In an `effect`, wrap writes in `untracked`.
7. No global generic class names (`.bar`, `.card`…). Component styles are scoped; global ones start with `d-`.
8. Colours only through tokens (`var(--…)`, or `core/theme.ts` on canvas and 3D after step 4).
9. Interface icons: `<app-icon name="…">` (Material Symbols). A new name must also be added, **in alphabetical order**, to
   `icon_names=` in `src/frontend/src/index.html`. Subject icons: `<app-glyph key="kind:…|school:…|influence:…">`.
10. One migration only, `Initial`. To flatten, from `src/backend` (stop the API first: `dotnet watch` would start it on the new schema):
    `rm Dendera.Api/Data/Migrations/*.cs && dotnet tool restore && dotnet ef migrations add Initial --project Dendera.Api --output-dir Data/Migrations`.
    An API started on an old DB fails in `Migrate()` ("table already exists"): expected until the DB is rebuilt. Check the schema on a new
    file: `ConnectionStrings__Dendera="Data Source=/tmp/dendera-new.db"`. After step 3 a schema change is a normal added migration,
    because real journal pages exist. SQLite cannot compare `DateTimeOffset` in SQL: filter in memory, or store Unix seconds (`long`).
11. Delete what you replace: no flags, no dead code, no commented-out code.
12. Do not refactor beyond the step. If the code contradicts the plan, the code is the truth: stop, tell Paride, propose.
13. Do not start servers that are already running: `curl -s localhost:5180/api/health` first.

## Commands

```bash
export PATH="$HOME/.dotnet:$PATH"; source ~/.nvm/nvm.sh && nvm use 24.22.3
cd src/backend && dotnet build && dotnet test
cd src/frontend && npx ng build
./scripts/run.sh --background
process-compose process restart api -U -u "${XDG_RUNTIME_DIR:-/tmp}/dendera-process-compose.sock"
```

API on :5180, Angular on :4200. `ng build` writes into `Dendera.Api/wwwroot`: restart the API afterwards.
If `dotnet` or `process-compose` is not found, look in `~/.dotnet`, `~/.local/bin`; do not install anything.

## Where things are

- Event engine: `Dendera.Core/Events/EventEngine.cs` (`Event`, `EventSession`). Rules: `RuleBook.cs`. Tiers: `Hierarchy.cs`.
- Window computation: `Dendera.Api/Services/TimelineService.cs`. Life scan: `FrequencyService.cs`.
- Localized views: `Endpoints/Views.cs` (`ViewBuilder.Event` makes the `EventView`). Endpoints: `Endpoints/ApiEndpoints.cs`.
- Narrator: `Services/Narrator.cs` (settings, HTTP call, validation, scheduler, `GlanceService`, `ThemeService`).
- JSON cache: `ViewCache` in `Services/Persistence.cs` (`GetOrAddAsync(key, life, make, ct)`).
- Frontend: `core/models.ts` (API types, keep in sync with Views), `core/api.ts`, `core/store.ts` (`Store.at` = chosen instant
  or null = now; `Store.moment`), `pages/home.ts`, `components/body-sky.ts`, `components/timeline.ts`.
- Contract tests that read the frontend's source with regular expressions: `FrontendContractTests.cs`. Keep the exact
  formats they look for, for example `'kind': { lane:` in `visuals.ts`.

## A step is finished when

1. every "Acceptance" point of its file is true;
2. `dotnet test` is green and `npx ng build` has no errors;
3. the app was opened (or Paride was asked for screenshots, **phone 390×844 and desktop**) and nothing else broke;
4. `CLAUDE.md` says the new truth (only what changed) and `dendera-3.md` has "Step N: done (date)" under its Order table;
5. you told Paride in Italian, in a few lines: what changed, what to look at, what is not verified.

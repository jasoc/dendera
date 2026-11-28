# Step 1 — Identity, true spans, links, versioned narrations

Do the parts in order; each ends with green tests.

## Part A — stop the waste first (5 minutes)

`Program.cs`: register `NarratorScheduler` only when `builder.Configuration.GetValue("Dendera:NarratorAuto", true)`.
`appsettings.Development.json`: add `"Dendera": { "NarratorAuto": false }` (merge with what is there).
The dev stack gets `ASPNETCORE_ENVIRONMENT=Development` from the root `.env`; check that the log says `Hosting environment: Development`.
Restart the stack. From now on a dev restart never calls the model; production (Docker) keeps the scheduler on. Tell Paride: with this flag no
automatic glance is written in dev.

## Part B — `Dendera.Api.Tests`

`src/backend/tests/Dendera.Api.Tests/Dendera.Api.Tests.csproj`: copy the packages and properties of `Dendera.Core.Tests.csproj`,
add `Microsoft.Extensions.TimeProvider.Testing` and a project reference to `Dendera.Api`. Add it to `Dendera.slnx`.
Create `TestHost.cs`:

- an open `SqliteConnection("Data Source=:memory:")`, a `DenderaDb` on it, `Database.Migrate()`;
- `FakeTimeProvider` at 2026-11-28T12:00Z;
- `FakeHandler : HttpMessageHandler` that counts calls and answers
  `{"choices":[{"message":{"content":"<queued json>"}}]}`;
- an `IHttpClientFactory` returning a client on that handler; a `ContentStore` on the repo's `rules` and `locales`
  (find the folder as `Content.FindBackend` does in `ContentTests.cs`);
- `EphemeralDataProtectionProvider`; settings rows so the narrator is enabled (endpoint `http://fake`, model `fake`, a key
  protected with that provider and the purpose `"Dendera.Narrator.Key"`).

## Part C — `EventMatch` (Core)

New `Dendera.Core/Events/EventMatch.cs`:

```csharp
/// <summary>What identifies an event across computations: rule and subjects, and when.</summary>
public sealed record EventRef(string RuleKey, string SubjectKey, DateTimeOffset Start, DateTimeOffset End, IReadOnlyList<DateTimeOffset> Peaks)
{
    public static EventRef Of(Event e) => new(e.RuleKey, e.SubjectKey, e.Start, e.End, e.Peaks);
}

public static class EventMatch
{
    /// <summary>Same rule and subjects, and the spans overlap or are closer than <paramref name="gap"/>.</summary>
    public static bool Same(EventRef a, EventRef b, TimeSpan gap) =>
        a.RuleKey == b.RuleKey && a.SubjectKey == b.SubjectKey && a.Start - gap <= b.End && b.Start - gap <= a.End;

    /// <summary>One-to-one pairs: candidates by largest overlap, then nearest start. Deterministic.</summary>
    public static IReadOnlyList<(int A, int B)> Pair(IReadOnlyList<EventRef> a, IReadOnlyList<EventRef> b, TimeSpan gap);

    /// <summary>Opaque, stable key for links: 16 hex digits of FNV-1a 64 over "ruleKey|subjectKey", "-", the anchor day
    /// (first peak, else start) as yyyyMMdd.</summary>
    public static string Key(EventRef e);
    public static string Hash(string ruleKey, string subjectKey);
}
```

`Pair`: build all pairs that are `Same`, sort by (overlap seconds desc, |start difference| asc, A, B), take greedily, each
index once. Move the private `Fnv` of `Themes.cs` here and reuse it.

Add to `EventView` (and `DEvent` in `models.ts`): `string SubjectKey`, `string Key` (= `EventMatch.Key`).

Tests: same event with edges shifted 2 h matches; dawn and dusk of one day (12 h apart, gap 3 h) do not; two passes far
apart do not; `Pair` is one-to-one.

## Part D — true spans

Problem: `/moment` computes ±36 h and the day payload 24 h, so a transit lasting months looks 5 days long: wrong tier, no
peaks. Solution: a second coarse pass, cached.

New `Dendera.Api/Services/SpanService.cs` (scoped):

```csharp
public sealed record SpanInfo(string RuleKey, string SubjectKey, DateTimeOffset Start, DateTimeOffset End,
    List<DateTimeOffset> Peaks, bool OpenStart, bool OpenEnd);

public Task<IReadOnlyList<SpanInfo>> SpansAsync(ProfileContext ctx, DateTimeOffset around, CancellationToken ct);
```

- Month `m` = first day of the UTC month of `around`. Window `m − 400 d … m + 431 d`, step 12 h.
- Providers: those with `SampleValidity == TimeSpan.Zero` and `Source` in `{ephemeris, human-design, life-times}` (the same
  set as `FrequencyService.ScanSources`; make that set internal and share it).
- Same loop as `FrequencyService.ScanNowAsync` (chunks of 120 days), then `session.Finish()`.
- Keep only events with `End − Start ≥ 2 days`. Cache with `ViewCache`, key
  `$"spans:{p.Id}:{ctx.ScanKey}:{string.Join(',', ctx.Schools.Select(s => s.Id))}:{rulesHash}:{m:yyyyMM}"`, 30 days (`RulesHash` is in
  `FrequencyService`: make it internal static).
- Expected cost: about 2 s once per month and profile. Measure and report it.

Core, pure, new `Dendera.Core/Events/EventSpans.cs`:

```csharp
/// <summary>Gives the events of a short window the start, peaks and end they really have.</summary>
public static IReadOnlyList<Event> Apply(IReadOnlyList<Event> fine, IReadOnlyList<EventRef> coarse, ISet<EventRef> openStart, ISet<EventRef> openEnd)
```

For each fine event with `OpenStart || OpenEnd`: the coarse span with the same rule and subject and the largest overlap
(gap 12 h). If found: `Start = min`, `End = max`; `Peaks` = coarse peaks **outside** the fine event's own span plus the fine
peaks, sorted; `OpenStart/OpenEnd` from the coarse one; new `Id` = `$"{RuleKey}|{SubjectKey}|{anchor:yyyyMMddHH}"`.
Keep a map old id → new id and rewrite every `FactIds` with it. Events not found are unchanged.

Call it in `TimelineService.ComputeAsync` when `step ≤ 3 h`, before `visible` is computed.

## Part E — facts and readings linked

All 207 readings of a real instant have empty `FactIds`, because only one school rule reads a fact; the others read signals.
Core, pure, `Dendera.Core/Events/EventLinks.cs`:

```csharp
public static IReadOnlyList<Event> Link(IReadOnlyList<Event> events)
```

For each reading with empty `FactIds`: facts that share at least one `SignalKeys` entry and overlap in time, ordered by overlap
desc, id; store their ids (max 3). Index facts by signal key: no N×M loop. Call it at the end of `ComputeAsync` (every step).
Expected on the real data of 2026-11-28: 112 of 207 readings linked. Write a test on a synthetic case.

## Part F — predictions without duplicates

`SnapshotAsync` gets `step`. Store a reading only if `step ≤ 3 h` **or** `End − Start ≥ 4 × step`. A reading that is `Same` (gap =
`step`) as a stored one of the profile updates that row: `Start = min`, `End = max`, `CreatedAt` unchanged; otherwise insert.
Load the candidates once (`ProfileId`, `RuleKey` in the list), match in memory.
`ReadingSnapshot` gets `SubjectKey` (max 300; index `ProfileId, RuleKey, SubjectKey`). No cleanup of old rows: the DB starts empty.

## Part G — stories that keep their id

`Theme` gets `IReadOnlyList<string> Bodies` (the union of its members' tokens). New entity `Story`:
`Id (string PK), ProfileId, Bodies, MembersJson (EventRef list), Start, End, UpdatedAt`.
In `ThemeService.ComputeAsync`, after `Themes.Build`: for each theme find the stored story of the profile that shares a body and
**at least half of the members of the smaller set** (`EventMatch.Same`, gap 10 d); the best one gives its id; its members and
span are updated. No match → new row with a new id (`Guid.CreateVersion7()`, "N"). One story is given
to one theme only. Return themes with the story id.

## Part H — versioned narrations

Entities (`DenderaDb.cs`):

```csharp
public sealed class Narration           // the document
{ public long Id; public int ProfileId; public string Kind; public string Subject; public string Language; }   // unique index on the last four

public sealed class NarrationVersion
{
    public string Id { get; set; } = Guid.CreateVersion7().ToString("N");
    public long NarrationId { get; set; }     // FK, cascade; index unique (NarrationId, Number)
    public int Number { get; set; }           // 1, 2, 3…
    public string Trigger { get; set; } = ""; // first | refresh | manual | mock
    public string Model { get; set; } = "";
    public string PromptVersion { get; set; } = ""; // first 8 hex of SHA-256 of system.md + <kind>.md
    public string Json { get; set; } = "";
    public string InputsJson { get; set; } = "[]";  // List<NarrationInput>
    public string ContextJson { get; set; } = "{}"; // NarrationContext
    public string? ReasonsJson { get; set; }  // what had changed when it was rewritten (List<GlanceChange>)
    public DateTimeOffset CreatedAt { get; set; }
}
public sealed record NarrationInput(string Key, string RuleKey, string SubjectKey, string Title, string Family,
    DateTimeOffset Start, DateTimeOffset End, List<DateTimeOffset> Peaks, int Tier);
public sealed record NarrationContext(List<string> Schools, string ProfileFingerprint);
```

(write them as properties). Replace the old `Narration` columns. Kinds are `day, week, month, year, chapter, self, story, event, suggestions`
(`glance` and `theme` disappear). Prompt files: rename `glance.md` → `day.md`, `theme.md` → `story.md`.

**Now flatten the migrations** (`00-read-first.md`, rule 10): all entities of this step (`Story`, `Narration`, `NarrationVersion`,
`ReadingSnapshot.SubjectKey`) in the one `Initial`. Stop the API first, then ask Paride to rebuild the DB.

### `GlanceDiff` (Core, pure, `Dendera.Core/Events/GlanceDiff.cs`)

```csharp
public sealed record GlanceChange(string Type, string Title, DateTimeOffset? Was, DateTimeOffset? Is); // gone | new | moved | schools | profile
public sealed record GlanceTolerance(TimeSpan Move, TimeSpan Match);
public static IReadOnlyList<GlanceChange> Compare(
    IReadOnlyList<DiffEvent> told, IReadOnlyList<DiffEvent> all, IReadOnlyList<DiffEvent> top,
    DateTimeOffset from, DateTimeOffset to, GlanceTolerance tolerance);
```

`DiffEvent` = `EventRef` + `Title`. `told` = stored inputs, `all` = every event of the period now, `top` = the first half
(7 of 14) of today's `Pick`.

| Kind | Move | Match (gap for `Same`) |
|---|---|---|
| day, suggestions | 6 h | 36 h |
| week | 24 h | 72 h |
| month | 48 h | 5 d |
| year, story, event | 7 d | 15 d |
| chapter, self | 30 d | 60 d |

Pair `told` with `all`. Unpaired told → `gone`. Paired: compare start, end, and peaks (nearest to nearest) **only those that
fall inside [from, to]**; the first difference above `Move` → one `moved`. In `top` but unpaired with `told` → `new`.
At most 5 changes, in the order gone, moved, new. `schools` / `profile` come from comparing `NarrationContext`.
Fingerprint of the profile: birth UTC, birth and current lat/lon (2 decimals), house system, sex. **Not** rule versions.

### `NarratorService`

- `NarrateAsync` becomes `WriteAsync(profileId, kind, subject, lang, GlanceInput input, trigger, reasons, ct)` where
  `GlanceInput(object Payload, IReadOnlyList<NarrationInput> Inputs, IReadOnlySet<string> ValidIds, NarrationContext Context, DateTimeOffset From, DateTimeOffset To, IReadOnlyList<DiffEvent> All, IReadOnlyList<DiffEvent> Top)`.
  It always calls the model and appends a version. There is no hash any more.
- `EnsureAsync(...)`: returns the latest version if there is one, otherwise writes the first. The scheduler uses only this.
  It must not build the input when a version exists (cheap check first): take a `Func<Task<GlanceInput>>`.
- Both run inside `KeyedLock` (new singleton: `ConcurrentDictionary<string, SemaphoreSlim>`, key
  `profile|kind|subject|lang`); `EnsureAsync` checks again inside.
- Validation: an answer is valid with a non-empty headline and ≥ 1 kept paragraph. Invalid → call once more → invalid again →
  `NarratorException(l.T("error.narratorInvalid"))`, nothing stored. Every call counts towards the cap.
- `CachedAsync` → `LatestAsync(profileId, kind, subject, lang)` and `VersionsAsync(...)`.
- Scheduler back-off: a `ConcurrentDictionary<string, DateTimeOffset>` of failed keys, skipped for 6 hours.
- `FrequencyService.GetCompleteAsync(ctx)`: awaits life **and** climate. Freshness uses it, so a half-ready table never makes
  a text look old.
- `GlanceService` gets one method per kind that returns `GlanceInput` (day and week now; the others in step 6). `ThemeService`
  and event narration use the same path (kinds `story`, `event`).

### API (replace the glance, week, theme POST and event narration endpoints)

| Call | Answer |
|---|---|
| `GET /profiles/{id}/glances/{kind}/{subject}` | `{ enabled, auto, version: NarrationView\|null, versions: [{id, number, createdAt, trigger, model}] }`. DB only, never slow. `?v=3` gives that version. |
| `GET …/freshness` | `{ status: "fresh"\|"stale"\|"none", past: bool, reasons: [{type, title, text}] }`; computes. `text` is localized. |
| `POST …` | writes a version: trigger `first` if none, `refresh` if stale now, else `manual`. Returns the same as GET. |

`subject`: `2026-11-28` (day, suggestions), `2026-11-23` (week: its Monday), later `2026-11`, `2026`, chapter number, `self`;
story id; event `Key`. A bad subject → 400 with a localized error. Today and Monday come from the person's time zone.
`NarrationView` loses `Stale`, gains `Id, Number, Trigger, PromptVersion`.
Event ids contain `|`: in URLs use the event `Key`, and `FindEvent` by `Key` (hash equal, nearest anchor).

Texts (`locales/it/app.json`): `glance.change.gone` "non c'è più: {title}", `.new` "nuovo: {title}", `.moved` "{title}: spostato da {was} a {is}",
`.schools` "hai cambiato scuole", `.profile` "sono cambiati i tuoi dati", `error.narratorInvalid` "Il modello ha risposto in modo non valido, due volte. Riprova."

### UI (minimal here; the beautiful one is step 6)

`components/glance/version-picker.ts`, inputs `kind`, `subject`; used by the day, week and story cards: "v3 · oggi 14:20" opens a
`mat-menu` with the versions; badge "Non aggiornato" (or "È andata diversamente" when `past`) with the reasons; button **Rifai**.
It asks `freshness` after painting. An old version shows "Stai leggendo la v2" and "Torna all'ultima".

## Tests (Api.Tests)

1. the scheduler's work run 10 times with different events → exactly 1 call; 2. `EnsureAsync` in parallel ×2 → 1 call;
3. POST twice → versions 1 and 2, the first text unchanged; 4. invalid, then valid → 1 version, 2 calls counted; invalid
twice → 0 versions; 5. stored peak moved 2 h → fresh, 9 h → stale `moved`; event removed → `gone`; 8th in ranking new → fresh,
2nd → `new`; 6. schools changed → `schools`; 7. a story keeps its id over 60
consecutive days (real engine on the real sky, profile of `EventEngineTests`).

## Acceptance

- Restarting the API five times creates no version and no call.
- `/moment` now: no event with `openStart && openEnd` among the slow transits; > 100 readings have `factIds`.
- After rebuilding the DB and using the app for a while, `select count(*)` of overlapping readings of the same rule and subject is 0.
- `Data/Migrations` holds one migration, `Initial`, and a new empty DB starts the API.

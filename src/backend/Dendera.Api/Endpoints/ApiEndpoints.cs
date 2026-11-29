using System.Reflection;
using Dendera.Api.Data;
using Dendera.Api.Services;
using Dendera.Core.Astro;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Dendera.Core.Signals;
using Dendera.Sources;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Endpoints;

/// <summary>
/// Who owns the data of a request. On a self-hosted instance (<c>Dendera:Auth = none</c>, the default) there is one
/// implicit owner and this is null; a public instance resolves it from the authenticated user. Every profile query
/// goes through <see cref="Profiles"/>, so isolation lives in one place.
/// </summary>
public sealed class OwnerScope
{
    public string? Current => null;

    public IQueryable<Profile> Profiles(DenderaDb db) => db.Profiles.Where(p => p.OwnerId == Current);
}

public static class ApiEndpoints
{
    public const int MaxTimelineDays = 366 * 30;

    public static void MapDenderaApi(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api");

        var version = typeof(ApiEndpoints).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        api.MapGet("/health", () => Results.Ok(new { status = "ok", version }));

        // ---------- reference data ----------
        api.MapGet("/geocode", async (string q, string? lang, OpenMeteoGeocoder geo, CancellationToken ct) =>
            Results.Ok(await geo.SearchAsync(q, Locales.Resolve(lang), ct)));

        api.MapGet("/timezone/offset", (string tz, DateTime local, string? lang, ContentStore content) =>
            TimeZones.OffsetMinutesForLocal(tz, local) is { } minutes
                ? Results.Ok(new { offsetMinutes = minutes })
                : Results.NotFound(new { error = content.For(lang).T("error.unknownTimeZone", ("tz", tz)) }));

        // Everything the code implements, localized: influences with their coverage, the observatory, the schools
        // with their rules and relations, the body.
        api.MapGet("/catalog", (string? lang, ContentStore content, IEnumerable<ISignalProvider> providers, InfluenceStatusBoard board) =>
            Results.Ok(CatalogBuilder.Build(content.For(lang), content.Book, providers, board)));

        // ---------- profiles ----------
        var profiles = api.MapGroup("/profiles");

        profiles.MapGet("/", async (DenderaDb db, OwnerScope owner) =>
            Results.Ok((await owner.Profiles(db).OrderBy(p => p.Id).ToListAsync()).Select(ProfileDto.From)));

        profiles.MapGet("/{id:int}", async (int id, DenderaDb db, OwnerScope owner) =>
            await Find(db, owner, id) is { } p ? Results.Ok(ProfileDto.From(p)) : Results.NotFound());

        profiles.MapPost("/", async (ProfileInput input, string? lang, DenderaDb db, OwnerScope owner, ContentStore content, TimeProvider clock) =>
        {
            var errors = input.Validate().Select(k => content.For(lang).T(k)).ToList();
            if (errors.Count > 0) return Results.BadRequest(new { errors });
            var p = new Profile { CreatedAt = clock.GetUtcNow(), OwnerId = owner.Current };
            input.ApplyTo(p, content.Book);
            db.Profiles.Add(p);
            await db.SaveChangesAsync();
            return Results.Created($"/api/profiles/{p.Id}", ProfileDto.From(p));
        });

        profiles.MapPut("/{id:int}", async (int id, ProfileInput input, string? lang, DenderaDb db, OwnerScope owner, ContentStore content) =>
        {
            var errors = input.Validate().Select(k => content.For(lang).T(k)).ToList();
            if (errors.Count > 0) return Results.BadRequest(new { errors });
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            input.ApplyTo(p, content.Book);
            await db.SaveChangesAsync();
            return Results.Ok(ProfileDto.From(p));
        });

        profiles.MapPut("/{id:int}/schools", async (int id, SchoolsInput input, DenderaDb db, OwnerScope owner, ContentStore content) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            p.Schools = string.Join(',', content.Book.Normalize(input.Schools));
            await db.SaveChangesAsync();
            return Results.Ok(ProfileDto.From(p));
        });

        profiles.MapDelete("/{id:int}", async (int id, DenderaDb db, OwnerScope owner) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            db.Profiles.Remove(p);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        profiles.MapGet("/{id:int}/natal", async (int id, string? lang, DenderaDb db, OwnerScope owner, ProfileContextFactory factory,
            ContentStore content, IEphemeris eph) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var ctx = factory.Create(p);
            var views = new ViewBuilder(content.For(lang), content.Book, FrequencyTable.Empty);
            var hd = HumanDesign.Compute(eph, p.BirthUtc);
            return Results.Ok(new
            {
                points = views.Natal(ctx.Natal), cusps = ctx.Natal.Cusps, ctx.Natal.Ascendant, ctx.Natal.Midheaven,
                humanDesign = new HdView(hd.DefinedCenters.ToList(), hd.Gates.OrderBy(g => g).ToList()),
            });
        });

        // ---------- the instrument ----------
        // The moment: the sky at an instant, the active signals, the events going on, the body's lights, coverage.
        profiles.MapGet("/{id:int}/moment", async (int id, DateTimeOffset? at, string? schools, string? lang, DenderaDb db, OwnerScope owner,
            ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies, ContentStore content, IEphemeris eph,
            TimeProvider clock, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var ctx = factory.Create(p, ProfileContextFactory.ParseOverride(schools));
            var when = at ?? clock.GetUtcNow();
            var result = await timeline.ComputeAsync(ctx, when.AddHours(-36), when.AddHours(36), TimeSpan.FromHours(1), ct);
            var views = new ViewBuilder(content.For(lang ?? p.Language), content.Book, frequencies.Get(ctx));
            var active = result.Events.Where(e => e.ActiveAt(when)).ToList();
            var sky = ChartCalculator.PlaceSky(eph.Positions(when), ctx.Natal.Cusps)
                .Select(b => new SkyBodyView(b.Id, views.Name(b.Id), b.Longitude, b.Speed, b.Sign, b.Position, b.House, b.Retrograde, b.Latitude))
                .ToList();
            var hd = HumanDesign.Compute(eph, p.BirthUtc);
            var ramc = Zodiac.Norm(eph.SiderealTimeHours(when) * 15.0 + p.CurrentLongitude);
            var angles = new AnglesView(Houses.Ascendant(ramc, eph.Obliquity(when), p.CurrentLatitude), Houses.Midheaven(ramc, eph.Obliquity(when)),
                ramc, p.CurrentLatitude, p.CurrentLongitude, eph.Obliquity(when));
            var coverage = await timeline.CoverageAsync(when, when, clock.GetUtcNow(), ct);
            return Results.Ok(new MomentView(when, sky, views.Natal(ctx.Natal), ctx.Natal.Cusps.ToArray(),
                result.ActiveAt(when).Select(views.Signal).OrderBy(s => s.Source).ThenBy(s => s.Key).ToList(),
                active.Select(views.Event).ToList(), ViewBuilder.Lights(active), coverage.Select(views.Coverage).ToList(),
                new HdView(hd.DefinedCenters.ToList(), hd.Gates.OrderBy(g => g).ToList()), frequencies.Get(ctx).Size > 0, angles, eph.Helio(when)));
        });

        // The timeline: curves and events (facts and readings) over a window, with coverage. Any date the sources cover.
        profiles.MapGet("/{id:int}/timeline", async (int id, DateTimeOffset from, DateTimeOffset to, string? schools, string? lang,
            DenderaDb db, OwnerScope owner, ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies,
            ContentStore content, ViewCache cache, TimeProvider clock, CancellationToken ct) =>
        {
            var l = content.For(lang);
            if (to <= from) return Results.BadRequest(new { error = l.T("error.rangeInverted") });
            if ((to - from).TotalDays > MaxTimelineDays) return Results.BadRequest(new { error = l.T("error.rangeTooLong", ("days", MaxTimelineDays)) });
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var ctx = factory.Create(p, ProfileContextFactory.ParseOverride(schools));
            // A whole calendar year is kept in SQLite: past years for a month, the current one for a few hours.
            var wholeYear = from.UtcDateTime is { Month: 1, Day: 1 } && to == from.AddYears(1);
            var key = $"tl:{p.Id}:{ctx.ScanKey}:{p.Schools}:{schools}:{lang ?? p.Language}:{from:yyyyMMddHH}";
            if (wholeYear && await cache.GetAsync(key, ct) is { } hit) return Results.Content(hit, "application/json");
            var result = await timeline.ComputeAsync(ctx, from, to, null, ct);
            var views = new ViewBuilder(content.For(lang ?? p.Language), content.Book, await frequencies.GetAsync(ctx));
            var view = views.Timeline(result, ctx.Natal);
            if (!wholeYear) return Results.Ok(view);
            var json = System.Text.Json.JsonSerializer.Serialize(view, Json.Options);
            var past = to < clock.GetUtcNow().AddDays(-ArchivedProvider.LiveDays);
            await cache.SetAsync(key, json, past ? TimeSpan.FromDays(30) : TimeSpan.FromHours(6), ct);
            return Results.Content(json, "application/json");
        });

        // ---------- narrator ----------
        // Retention: how long signals, narrations, readings and cached views are kept; and what is stored now.
        api.MapGet("/settings/retention", async (DenderaDb db, CancellationToken ct) => Results.Ok(new
        {
            settings = await RetentionService.ReadAsync(db, ct),
            stored = new
            {
                samples = await db.Samples.CountAsync(ct), sampleDays = await db.SampleDays.CountAsync(ct),
                narrations = await db.Narrations.CountAsync(ct), readings = await db.Readings.CountAsync(ct), views = await db.Views.CountAsync(ct),
            },
        }));
        api.MapPut("/settings/retention", async (RetentionSettings input, DenderaDb db, TimeProvider clock, CancellationToken ct) =>
        {
            var clean = new RetentionSettings(Math.Max(0, input.SignalsDays), Math.Max(0, input.NarrationsDays), Math.Max(0, input.ReadingsDays), Math.Max(0, input.CacheDays));
            await RetentionService.WriteAsync(db, clean, ct);
            var removed = await RetentionService.CleanAsync(db, clock.GetUtcNow(), ct);
            return Results.Ok(new { settings = clean, removed });
        });
        // Empties the computed views (timelines, themes, frequency tables): they are rebuilt on demand.
        api.MapDelete("/settings/cache", async (DenderaDb db, CancellationToken ct) => Results.Ok(new { removed = await db.Views.ExecuteDeleteAsync(ct) }));

        api.MapGet("/settings/narrator", async (LlmClient narrator, CancellationToken ct) =>
            Results.Ok(await narrator.SettingsAsync(ct)));

        api.MapGet("/settings/narrator/models", async (string? endpoint, LlmClient narrator, CancellationToken ct) =>
            Results.Ok(await narrator.ModelsAsync(endpoint, ct)));

        api.MapPut("/settings/narrator", async (NarratorSettingsInput input, LlmClient narrator, CancellationToken ct) =>
            Results.Ok(await narrator.SaveAsync(input, ct)));

        // In arrivo: what is worth knowing in the next days (rare or personal events), ranked, with "tra N giorni".
        profiles.MapGet("/{id:int}/upcoming", async (int id, int? days, string? lang, DenderaDb db, OwnerScope owner,
            ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies, ContentStore content,
            TimeProvider clock, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var ctx = factory.Create(p);
            var now = clock.GetUtcNow();
            var span = Math.Clamp(days ?? 14, 1, 60);
            var result = await timeline.ComputeAsync(ctx, now, now.AddDays(span), TimeSpan.FromHours(3), ct);
            var views = new ViewBuilder(content.For(lang ?? p.Language), content.Book, await frequencies.GetAsync(ctx));
            string[] notable = ["station", "stations-cluster", "eclipse", "transit", "retrograde", "full-moon", "new-moon", "geomagnetic-storm", "ingress", "sky-aspect"];
            var list = result.Events.Where(e => e.Family == EventFamilies.Fact && notable.Contains(e.Rule))
                .Select(views.Event)
                .Select(e => (e, when: e.Peaks.Where(x => x >= now).DefaultIfEmpty(e.Start).First()))
                .Where(x => x.when >= now.AddHours(-12) && (x.e.Start >= now.AddHours(-12) || x.e.Peaks.Any(pk => pk >= now)))
                .Select(x => (x.e, x.when, score: (x.e.Frequency?.Once == true ? 100 : 0) + Math.Min(50, (x.e.Frequency?.EveryDays ?? 0) / 365) + x.e.Peaks.Count))
                .OrderByDescending(x => x.score).ThenBy(x => x.when).Take(8)
                .Select(x => new
                {
                    @event = x.e, at = x.when,
                    inDays = views.L.T("upcoming.inDays", ("n", Math.Max(0, (int)Math.Round((x.when - now).TotalDays)))),
                })
                .ToList();
            return Results.Ok(list);
        });

        // The long stories around an instant, with their cards if written.
        profiles.MapGet("/{id:int}/themes", async (int id, DateTimeOffset? at, string? lang, DenderaDb db, OwnerScope owner,
            ThemeService themes, TimeProvider clock, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            return Results.Ok(await themes.ThemesAsync(p, at ?? clock.GetUtcNow(), lang ?? p.Language, ct));
        });
        // The path of a body between two dates, as seen from the Earth and around the Sun (the stories' small scenes).
        api.MapGet("/ephemeris/path", (string body, DateTimeOffset from, DateTimeOffset to, int? n, IEphemeris eph) =>
        {
            var count = Math.Clamp(n ?? 60, 2, 400);
            if (to <= from || (to - from).TotalDays > 366 * 100 || !Bodies.All.Contains(body)) return Results.BadRequest();
            return Results.Ok(Enumerable.Range(0, count).Select(i =>
            {
                var t = from + (to - from) * ((double)i / (count - 1));
                var p = eph.Position(body, t);
                var helio = eph.Helio(t);
                double[]? Helio(string id) => helio.FirstOrDefault(h => h.Body == id) is { } h ? [Math.Round(h.X, 4), Math.Round(h.Y, 4)] : null;
                return new { at = t, lon = Math.Round(p.Longitude, 4), lat = Math.Round(p.Latitude, 4), speed = Math.Round(p.Speed, 5), helio = Helio(body), earth = Helio("earth") };
            }));
        });

        profiles.MapGet("/{id:int}/glances/board", async (int id, DateTimeOffset? at, string? lang, DenderaDb db, OwnerScope owner,
            GlanceService glances, LlmClient llm, TimeProvider clock, CancellationToken ct) =>
            await Find(db, owner, id) is { } p
                ? Results.Ok(new { enabled = (await llm.SettingsAsync(ct)).Enabled, levels = await glances.BoardAsync(p, at ?? clock.GetUtcNow(), lang ?? p.Language, ct) })
                : Results.NotFound());

        // Glances: day, week, story, event… Reading is only a database read; freshness computes; POST always writes a new version.
        profiles.MapGet("/{id:int}/glances/{kind}/{subject}", async (int id, string kind, string subject, int? v, string? lang, DenderaDb db,
            OwnerScope owner, GlanceService glances, NarrationStore store, NarrationJobs jobs, LlmClient llm, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            if (glances.Normalize(p, kind, subject) is not { } s) return Results.NotFound();
            var loc = Locales.Resolve(lang ?? p.Language);
            return Results.Ok(new
            {
                enabled = (await llm.SettingsAsync(ct)).Enabled, kind, subject = s, writing = jobs.Running(id, kind, s, loc),
                versions = await store.VersionsAsync(id, kind, s, loc, ct), narration = await store.GetAsync(id, kind, s, loc, v, ct),
                events = NarrationStore.Cited(await store.RowAsync(id, kind, s, loc, v, ct)), period = glances.PeriodOf(p, kind, s),
            });
        });
        profiles.MapGet("/{id:int}/glances/{kind}/{subject}/freshness", async (int id, string kind, string subject, string? lang, DenderaDb db,
            OwnerScope owner, GlanceService glances, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            if (glances.Normalize(p, kind, subject) is not { } s) return Results.NotFound();
            return Results.Ok(await glances.FreshnessAsync(p, kind, s, lang ?? p.Language, ct));
        });
        profiles.MapPost("/{id:int}/glances/{kind}/{subject}", async (int id, string kind, string subject, string? lang, DenderaDb db,
            OwnerScope owner, GlanceService glances, NarrationJobs jobs, LlmClient llm, ContentStore content, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            if (glances.Normalize(p, kind, subject) is not { } s) return Results.NotFound();
            var loc = Locales.Resolve(lang ?? p.Language);
            if (!(await llm.SettingsAsync(ct)).Enabled) return Results.BadRequest(new { error = content.For(loc).T("error.narratorOff") });
            // The writing goes on by itself: the page follows it, and finds it again after a reload.
            return Results.Accepted(value: jobs.Start(id, kind, s, loc));
        });
        profiles.MapGet("/{id:int}/glances/{kind}/{subject}/job", async (int id, string kind, string subject, int? attempt, int? from, string? lang,
            DenderaDb db, OwnerScope owner, GlanceService glances, NarrationJobs jobs) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            if (glances.Normalize(p, kind, subject) is not { } s) return Results.NotFound();
            return Results.Ok(new { job = jobs.Get(id, kind, s, Locales.Resolve(lang ?? p.Language), attempt ?? 0, from ?? 0) });
        });

        // One event by its key (links): whatever window it is asked from.
        profiles.MapGet("/{id:int}/events/{key}", async (int id, string key, string? lang, DenderaDb db, OwnerScope owner,
            ProfileContextFactory factory, GlanceService glances, FrequencyService frequencies, ContentStore content, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var ctx = factory.Create(p);
            if (await glances.FindAsync(ctx, key, ct) is not { } found) return Results.NotFound(new { error = content.For(lang).T("error.eventNotFound") });
            return Results.Ok(new ViewBuilder(content.For(lang ?? p.Language), content.Book, frequencies.Get(ctx)).Event(found.Event));
        });
    }

    internal static Task<Profile?> Find(DenderaDb db, OwnerScope owner, int id) =>
        owner.Profiles(db).SingleOrDefaultAsync(p => p.Id == id);
}

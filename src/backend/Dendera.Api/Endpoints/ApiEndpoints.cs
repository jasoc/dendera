using System.Reflection;
using Dendera.Api.Data;
using Dendera.Api.Services;
using Dendera.Core.Astro;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Dendera.Core.Journal;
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

        // ---------- journal ----------
        profiles.MapGet("/{id:int}/journal", async (int id, DateOnly? from, DateOnly? to, DenderaDb db, OwnerScope owner) =>
        {
            if (await Find(db, owner, id) is null) return Results.NotFound();
            var q = db.Journal.Where(j => j.ProfileId == id);
            if (from is { } f) q = q.Where(j => j.Date >= f);
            if (to is { } t) q = q.Where(j => j.Date <= t);
            return Results.Ok((await q.OrderByDescending(j => j.Date).ToListAsync()).Select(JournalDto.From));
        });

        profiles.MapPut("/{id:int}/journal/{date}", async (int id, DateOnly date, JournalDto input, string? lang, DenderaDb db, OwnerScope owner,
            ContentStore content, TimeProvider clock) =>
        {
            var errors = input.Validate().Select(k => content.For(lang).T(k)).ToList();
            if (errors.Count > 0) return Results.BadRequest(new { errors });
            if (await Find(db, owner, id) is null) return Results.NotFound();
            var day = await db.Journal.SingleOrDefaultAsync(j => j.ProfileId == id && j.Date == date);
            if (day is null)
            {
                day = new JournalDay { ProfileId = id, Date = date };
                db.Journal.Add(day);
            }
            input.ApplyTo(day);
            day.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
            return Results.Ok(JournalDto.From(day));
        });

        profiles.MapDelete("/{id:int}/journal/{date}", async (int id, DateOnly date, DenderaDb db, OwnerScope owner) =>
        {
            if (await Find(db, owner, id) is null) return Results.NotFound();
            var deleted = await db.Journal.Where(j => j.ProfileId == id && j.Date == date).ExecuteDeleteAsync();
            return deleted == 0 ? Results.NotFound() : Results.NoContent();
        });

        // The test of every school: journal days inside stored predictions against the other days, per rule.
        profiles.MapGet("/{id:int}/track-record", async (int id, string? lang, DenderaDb db, OwnerScope owner, ContentStore content) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var l = content.For(lang ?? p.Language);
            var days = (await db.Journal.Where(j => j.ProfileId == id).ToListAsync()).Select(d => JournalDto.From(d).ToCore()).ToList();
            var snaps = await db.Readings.Where(r => r.ProfileId == id).ToListAsync();
            var offset = TimeZones.OffsetAt(p.CurrentTimeZone, DateTimeOffset.UtcNow);
            var predictions = snaps.Select(r => new PredictedReading(r.RuleKey, r.School,
                DateOnly.FromDateTime(r.Start.ToOffset(offset).DateTime), DateOnly.FromDateTime(r.End.ToOffset(offset).DateTime),
                r.CreatedAt, r.Valence)).ToList();
            var options = new TrackRecordOptions();
            var findings = TrackRecord.Analyze(days, predictions, options);
            string? message = days.Count < options.MinDays ? l.T("trackRecord.tooFew", ("min", options.MinDays), ("n", days.Count)) : null;
            return Results.Ok(new TrackRecordView(days.Count, snaps.Count, message, findings.Select(f =>
            {
                var (owner2, rule) = (f.RuleKey.Split('/')[0], f.RuleKey.Split('/')[^1]);
                var metric = l.T($"metric.{f.Metric}");
                return new RuleFindingView(f.RuleKey, f.School, l.T($"rule.{owner2}.{rule}.name"), f.Metric, metric, f.DaysIn, f.DaysOut,
                    Math.Round(f.MeanIn, 2), Math.Round(f.MeanOut, 2), Math.Round(f.Difference, 2), f.P, f.Q, f.Evidence, f.Better,
                    l.T(f.Better ? "trackRecord.better" : "trackRecord.worse", ("metric", metric)));
            }).ToList()));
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

        api.MapGet("/settings/narrator", async (NarratorService narrator, CancellationToken ct) =>
            Results.Ok(await narrator.SettingsAsync(ct)));

        api.MapGet("/settings/narrator/models", async (string? endpoint, NarratorService narrator, CancellationToken ct) =>
            Results.Ok(await narrator.ModelsAsync(endpoint, ct)));

        api.MapPut("/settings/narrator", async (NarratorSettingsInput input, NarratorService narrator, CancellationToken ct) =>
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
        profiles.MapPost("/{id:int}/themes/{themeId}", async (int id, string themeId, DateTimeOffset? at, string? lang, bool? force,
            DenderaDb db, OwnerScope owner, ThemeService themes, TimeProvider clock, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var t = (await themes.ThemesAsync(p, at ?? clock.GetUtcNow(), lang ?? p.Language, ct)).FirstOrDefault(x => x.Id == themeId);
            if (t is null) return Results.NotFound();
            try { return Results.Ok(await themes.WriteAsync(p, t, lang ?? p.Language, force ?? false, ct)); }
            catch (NarratorException ex) { return Results.BadRequest(new { error = ex.Message }); }
        });

        // The week's summary (cached; POST writes it).
        profiles.MapGet("/{id:int}/week", async (int id, DateOnly? date, string? lang, DenderaDb db, OwnerScope owner,
            NarratorService narrator, TimeProvider clock, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var monday = GlanceService.MondayOf(date ?? DateOnly.FromDateTime(clock.GetUtcNow().DateTime));
            var settings = await narrator.SettingsAsync(ct);
            return Results.Ok(new { enabled = settings.Enabled, monday, narration = await narrator.CachedAsync(id, "week", monday.ToString("yyyy-MM-dd"), Locales.Resolve(lang ?? p.Language), null, ct) });
        });
        profiles.MapPost("/{id:int}/week", async (int id, DateOnly? date, string? lang, bool? force, DenderaDb db, OwnerScope owner,
            GlanceService glances, TimeProvider clock, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var monday = GlanceService.MondayOf(date ?? DateOnly.FromDateTime(clock.GetUtcNow().DateTime));
            try { return Results.Ok(await glances.WeekAsync(p, monday, lang ?? p.Language, force ?? false, ct)); }
            catch (NarratorException ex) { return Results.BadRequest(new { error = ex.Message }); }
        });

        // The cached glance of a day (never calls the model): null when there is none yet.
        profiles.MapGet("/{id:int}/glance", async (int id, DateOnly date, string? lang, DenderaDb db, OwnerScope owner,
            NarratorService narrator, TimeProvider clock, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var settings = await narrator.SettingsAsync(ct);
            var loc = Locales.Resolve(lang ?? p.Language);
            var today = DateOnly.FromDateTime(clock.GetUtcNow().ToOffset(TimeZones.OffsetAt(p.CurrentTimeZone, clock.GetUtcNow())).DateTime);
            var auto = date.DayNumber - today.DayNumber >= -1 && date.DayNumber - today.DayNumber < settings.WindowDays - 1;
            return Results.Ok(new
            {
                enabled = settings.Enabled, auto,
                narration = await narrator.CachedAsync(id, "glance", date.ToString("yyyy-MM-dd"), loc, null, ct),
            });
        });

        // Writes the glance of a day now (the "Genera con l'AI" button, or a refresh).
        profiles.MapPost("/{id:int}/glance", async (int id, DateOnly date, string? lang, bool? force, DenderaDb db, OwnerScope owner,
            GlanceService glances, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            try { return Results.Ok(await glances.GlanceAsync(p, date, lang ?? p.Language, force ?? false, ct)); }
            catch (NarratorException ex) { return Results.BadRequest(new { error = ex.Message }); }
        });

        // Describes one event with the narrator (on demand, cached per event).
        profiles.MapPost("/{id:int}/events/narrate", async (int id, string eventId, DateTimeOffset from, DateTimeOffset to, string? lang,
            bool? force, DenderaDb db, OwnerScope owner, ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies,
            ContentStore content, NarratorService narrator, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            var loc = Locales.Resolve(lang ?? p.Language);
            var ctx = factory.Create(p);
            var result = await timeline.ComputeAsync(ctx, from, to, null, ct);
            var target = FindEvent(result.Events, eventId);
            if (target is null) return Results.NotFound(new { error = content.For(loc).T("error.eventNotFound") });
            var views = new ViewBuilder(content.For(loc), content.Book, await frequencies.GetAsync(ctx));
            var related = result.Events.Where(e => e.Id == target.Id || e.FactIds.Contains(target.Id) || target.FactIds.Contains(e.Id)
                || (e.Family != target.Family && e.SignalKeys.Intersect(target.SignalKeys).Any() && e.End >= target.Start && e.Start <= target.End))
                .Select(views.Event).ToList();
            var payload = NarratorService.Payload(target.Id, related, ctx, target.Peaks.FirstOrDefault(target.Start), []);
            try
            {
                return Results.Ok(await narrator.NarrateAsync(p.Id, "event", target.Id, loc, payload,
                    related.Select(e => e.Id).ToHashSet(), force ?? false, ct));
            }
            catch (NarratorException ex) { return Results.BadRequest(new { error = ex.Message }); }
        });

        profiles.MapGet("/{id:int}/events/narration", async (int id, string eventId, string? lang, DenderaDb db, OwnerScope owner,
            NarratorService narrator, CancellationToken ct) =>
        {
            if (await Find(db, owner, id) is not { } p) return Results.NotFound();
            return Results.Ok(new { narration = await narrator.CachedAsync(id, "event", eventId, Locales.Resolve(lang ?? p.Language), null, ct) });
        });
    }

    /// <summary>
    /// The same event computed again on another window: the exact id when it matches, otherwise the event of the same
    /// rule and subject closest to the anchor in the id (a window with another step moves the refined peak by hours).
    /// </summary>
    private static Event? FindEvent(IReadOnlyList<Event> events, string id)
    {
        var exact = events.FirstOrDefault(e => e.Id == id);
        if (exact is not null) return exact;
        var cut = id.LastIndexOf('|');
        if (cut < 0) return null;
        var prefix = id[..cut];
        DateTimeOffset? anchor = DateTime.TryParseExact(id[(cut + 1)..], "yyyyMMddHH", System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal, out var a)
            ? new DateTimeOffset(a, TimeSpan.Zero) : null;
        return events.Where(e => e.Id.StartsWith(prefix + "|", StringComparison.Ordinal))
            .OrderBy(e => anchor is { } t ? Math.Abs(((e.Peaks.Count > 0 ? e.Peaks[0] : e.Start) - t).TotalHours) : 0)
            .FirstOrDefault();
    }

    private static Task<Profile?> Find(DenderaDb db, OwnerScope owner, int id) =>
        owner.Profiles(db).SingleOrDefaultAsync(p => p.Id == id);
}

using System.Globalization;
using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Core.Astro;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

public sealed record LevelView(string Kind, string Subject, DateOnly From, DateOnly To, string? Headline, int? Number, string? Trigger, DateTimeOffset? CreatedAt, bool Writing);

public sealed record FreshnessView(string State, bool Past, IReadOnlyList<string> Reasons);

/// <summary>What each kind of glance is about: the period, its events, what is told. Dates live in the person's time zone.</summary>
public sealed class GlanceService(
    ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies, ContentStore content,
    NarrationWriter writer, NarrationStore store, NarrationLocks locks, ThemeService themes, SpanService spans, JournalService journal, CorrespondenceService correspondences, PersonService person, NarrationJobs jobs, TimeProvider clock,
    IEphemeris ephemeris, ILogger<GlanceService> log)
{
    public static readonly IReadOnlySet<string> Kinds = new HashSet<string> { "day", "week", "month", "year", "chapter", "self", "story", "event", "suggestions" };

    private static bool TryDate(string s, out DateOnly d) => DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out d);

    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>The stored subject for what a link says ("now", any date of a week); null when it makes no sense.</summary>
    public string? Normalize(Profile p, string kind, string subject)
    {
        if (!Kinds.Contains(kind) || string.IsNullOrWhiteSpace(subject) || subject.Length > 100) return null;
        if (kind is "story" or "event") return subject;
        return PeriodOf(p, kind == "suggestions" ? "day" : kind, subject)?.Subject;
    }

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<DateTimeOffset, IReadOnlyList<DateOnly>> ChaptersByBirth = new();

    /// <summary>The period a subject names, in the person's time zone.</summary>
    public Period? PeriodOf(Profile p, string kind, string subject) => Periods.Parse(kind, subject, factory.Create(p).LocalDate(clock.GetUtcNow()),
        DateOnly.FromDateTime(p.BirthLocal), ChaptersByBirth.GetOrAdd(p.BirthUtc, b => Periods.Chapters(ephemeris, b)));

    public Task<NarrationView> EnsureAsync(Profile p, string kind, string subject, string lang, CancellationToken ct) =>
        writer.EnsureAsync(p.Id, kind, subject, Locales.Resolve(lang), () => RequireAsync(p, kind, subject, lang, ct), ct);

    public Task<NarrationView> WriteAsync(Profile p, string kind, string subject, string lang, CancellationToken ct) =>
        writer.WriteAsync(p.Id, kind, subject, Locales.Resolve(lang), () => RequireAsync(p, kind, subject, lang, ct), ct);

    private async Task<GlanceInputs> RequireAsync(Profile p, string kind, string subject, string lang, CancellationToken ct) =>
        await InputsAsync(p, kind, subject, lang, ct) ?? throw new NarratorException(content.For(lang).T("error.eventNotFound"));

    public async Task<FreshnessView> FreshnessAsync(Profile p, string kind, string subject, string lang, CancellationToken ct)
    {
        var last = await store.RowAsync(p.Id, kind, subject, Locales.Resolve(lang), null, ct);
        if (last is null) return new FreshnessView("none", false, []);
        if (await InputsAsync(p, kind, subject, lang, ct) is not { } now) return new FreshnessView("fresh", true, []);
        var l = content.For(lang);
        var reasons = NarrationWriter.Reasons(kind, last, now);
        return new FreshnessView(reasons.Count == 0 ? "fresh" : "stale", now.To < clock.GetUtcNow(), reasons.Select(r =>
            l.T($"glance.reason.{r.Kind}", ("title", r.Title), ("at", r.At is { } t ? t.ToOffset(now.Context.CurrentOffset(t)).DateTime.ToString("d/M, HH:mm", CultureInfo.InvariantCulture) : ""))).ToList());
    }

    public async Task<GlanceInputs?> InputsAsync(Profile p, string kind, string subject, string lang, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        // The day's order and tiers need both frequency tables: without them the first text would always look stale.
        var views = new ViewBuilder(content.For(lang), content.Book, await frequencies.GetCompleteAsync(ctx));
        return kind switch
        {
            "day" when TryDate(subject, out var d) => await DayAsync(ctx, views, d, lang, ct),
            "week" when PeriodOf(p, kind, subject) is { } w => await SpanAsync(ctx, views, w, TimeSpan.FromHours(3), e => true, lang, ct),
            "month" when PeriodOf(p, kind, subject) is { } m => await SpanAsync(ctx, views, m, TimeSpan.FromHours(3), e => e.Tier <= Hierarchy.Days, lang, ct),
            "year" when PeriodOf(p, kind, subject) is { } y => await SpanAsync(ctx, views, y, TimeSpan.FromDays(1), e => e.Tier <= Hierarchy.Season && e.Family == EventFamilies.Fact, lang, ct),
            "chapter" when PeriodOf(p, kind, subject) is { } c => await LifeAsync(ctx, views, c, lang, ct),
            "self" => await SelfAsync(ctx, views, lang, ct),
            "suggestions" when TryDate(subject, out var sd) => await SuggestionsAsync(ctx, sd, lang, ct),
            "story" => await StoryAsync(ctx, subject, lang, ct),
            "event" => await EventAsync(ctx, views, subject, ct),
            _ => null,
        };
    }

    private async Task<GlanceInputs> DayAsync(ProfileContext ctx, ViewBuilder views, DateOnly date, string lang, CancellationToken ct)
    {
        var (from, to) = (ctx.Midnight(date), ctx.Midnight(date.AddDays(1)));
        var result = await timeline.ComputeAsync(ctx, from, to, TimeSpan.FromHours(1), ct);
        var all = result.Events.Select(views.Event).ToList();
        // The season has its own text: the day's glance leaves its transits out, unless one is exact today.
        var stories = (await themes.ThemesAsync(ctx.Profile, from.AddHours(12), lang, ct)).SelectMany(t => t.Members)
            .Select(m => (m.RuleKey, m.SubjectKey)).ToHashSet();
        var told = NarrationWriter.Pick(all.Where(e => e.Peaks.Any(x => x >= from && x < to) && e.Tier < Hierarchy.Days
            || e.Tier >= Hierarchy.Days && !stories.Contains((e.RuleKey, e.SubjectKey))));
        return new GlanceInputs(ctx, Iso(date), from, to, told, all, await JournalAsync(ctx, date, ct), await AlreadyAsync(ctx.Profile, "day", date, lang, ct));
    }

    private async Task<IReadOnlyList<object>> JournalAsync(ProfileContext ctx, DateOnly date, CancellationToken ct) =>
        (await journal.ValuesAsync(ctx.Profile.Id, date.AddDays(-6), date, ct)).OrderBy(d => d.Key)
        .Select(d => (object)new { Date = d.Key, Values = d.Value.Where(v => v.Value > 0).ToDictionary(v => v.Key, v => v.Value) }).ToList();

    private async Task<GlanceInputs> SpanAsync(ProfileContext ctx, ViewBuilder views, Period period, TimeSpan step, Func<EventView, bool> tell, string lang, CancellationToken ct)
    {
        var (from, to) = (ctx.Midnight(period.From), ctx.Midnight(period.To));
        var result = await timeline.ComputeAsync(ctx, from, to, step, ct);
        var all = result.Events.Select(views.Event).Where(tell).ToList();
        return new GlanceInputs(ctx, period.Subject, from, to, NarrationWriter.Pick(all), all, [], await AlreadyAsync(ctx.Profile, period.Kind, period.From, lang, ct));
    }

    private async Task<GlanceInputs> LifeAsync(ProfileContext ctx, ViewBuilder views, Period period, string lang, CancellationToken ct)
    {
        var (from, to) = (ctx.Midnight(period.From), ctx.Midnight(period.To));
        var all = (await frequencies.LifeEventsAsync(ctx)).Where(e => e.End >= from && e.Start <= to).Select(views.Event).DistinctBy(e => e.Key).ToList();
        var told = Heaviest(all, 20);
        var label = $"{period.From.Year}–{period.To.Year}";
        return new GlanceInputs(ctx, label, from, to, told, all, [], await AlreadyAsync(ctx.Profile, period.Kind, period.From, lang, ct));
    }

    /// <summary>The slow transits first (what shapes years), then the rarest of the rest.</summary>
    private static IReadOnlyList<EventView> Heaviest(IEnumerable<EventView> events, int max) =>
        events.Select(e => (Event: e, Slow: SlowBodies.Contains(e.Subjects.GetValueOrDefault("transitBody") ?? "") ? 1 : 0))
            .OrderByDescending(x => x.Slow).ThenByDescending(x => x.Event.Subjects.GetValueOrDefault("aspect") is "conjunction" or "opposition" or "square")
            .ThenBy(x => x.Event.Tier).ThenByDescending(x => x.Event.Score).Select(x => x.Event).Take(max).ToList();

    private static readonly HashSet<string> SlowBodies = ["saturn", "uranus", "neptune", "pluto"];
    private const int PerChapter = 4;

    /// <summary>The whole person: the portrait at birth, the chapters of the life with their big passages, the crowded seasons.</summary>
    private async Task<GlanceInputs> SelfAsync(ProfileContext ctx, ViewBuilder views, string lang, CancellationToken ct)
    {
        var p = ctx.Profile;
        var birth = DateOnly.FromDateTime(p.BirthLocal);
        var all = (await frequencies.LifeEventsAsync(ctx)).Where(e => Themes.Weight(e) > 0).Select(views.Event).DistinctBy(e => e.Key).ToList();
        var starts = ChaptersByBirth.GetOrAdd(p.BirthUtc, b => Periods.Chapters(ephemeris, b));
        var seasons = await themes.LifeAsync(p, lang, ct);
        var told = new List<EventView>();
        var chapters = new List<object>();
        for (var i = 0; i < starts.Count; i++)
        {
            var (a, b) = (ctx.Midnight(starts[i]), ctx.Midnight(i + 1 < starts.Count ? starts[i + 1] : birth.AddYears(Periods.LifeYears)));
            // An event belongs to the chapter of its first peak.
            var list = Heaviest(all.Where(e => e.Peaks.Count > 0 && e.Peaks[0] >= a && e.Peaks[0] < b), PerChapter);
            told.AddRange(list);
            chapters.Add(new { fromAge = starts[i].Year - birth.Year, toAge = b.Year - birth.Year, fromYear = a.Year, toYear = b.Year, events = list.Select(e => e.Key) });
        }
        var (data, ids) = await person.PortraitAsync(p, views, ct);
        var extra = new
        {
            portrait = data, chapters,
            crowdedSeasons = seasons.Select(s => new { from = s.Start.ToString("yyyy-MM"), to = s.End.ToString("yyyy-MM"), what = s.Members.Take(5).Select(m => m.Title) }),
            today = ctx.LocalDate(clock.GetUtcNow()).ToString("yyyy-MM"),
        };
        told = told.DistinctBy(e => e.Key).ToList();
        return new GlanceInputs(ctx, "", ctx.Midnight(birth), ctx.Midnight(birth.AddYears(Periods.LifeYears)), told, told, [], [], extra, ids);
    }

    /// <summary>The headlines of the wider levels: told once, up there.</summary>
    private async Task<IReadOnlyList<string>> AlreadyAsync(Profile p, string kind, DateOnly date, string lang, CancellationToken ct)
    {
        var list = new List<string>();
        foreach (var wider in Periods.Kinds.SkipWhile(k => k != kind).Skip(1))
            if (PeriodOf(p, wider, Iso(date)) is { } period
                && await store.GetAsync(p.Id, wider, period.Subject, Locales.Resolve(lang), null, ct) is { } n) list.Add(n.Headline);
        return list;
    }

    /// <summary>The board: the period of each level around an instant, with the headline of its latest text.</summary>
    public async Task<IReadOnlyList<LevelView>> BoardAsync(Profile p, DateTimeOffset at, string lang, CancellationToken ct)
    {
        var date = Iso(factory.Create(p).LocalDate(at));
        var list = new List<LevelView>();
        foreach (var kind in Periods.Kinds)
        {
            if (PeriodOf(p, kind, date) is not { } period) continue;
            var n = await store.GetAsync(p.Id, kind, period.Subject, Locales.Resolve(lang), null, ct);
            list.Add(new LevelView(kind, period.Subject, period.From, period.To, n?.Headline, n?.Number, n?.Trigger, n?.CreatedAt,
                jobs.Running(p.Id, kind, period.Subject, Locales.Resolve(lang))));
        }
        return list;
    }

    private async Task<GlanceInputs?> SuggestionsAsync(ProfileContext ctx, DateOnly date, string lang, CancellationToken ct)
    {
        var (list, _, _) = await correspondences.SuggestionsAsync(ctx.Profile, lang, false, ct);
        if (list.Count == 0) return null;
        list = list.Take(3).ToList();
        var told = list.Select(s => s.Event).DistinctBy(e => e.Key).ToList();
        var from = ctx.Midnight(date);
        return new GlanceInputs(ctx, Iso(date), from, from.AddDays(CorrespondenceService.AheadDays), told, told,
            list.Select(s => (object)new { what = s.Title, when = s.When, howOften = s.Share >= 0.75 ? "quasi sempre" : s.Share >= 0.5 ? "spesso" : "a volte", because = s.Event.Title }).ToList(), []);
    }

    private async Task<GlanceInputs?> StoryAsync(ProfileContext ctx, string id, string lang, CancellationToken ct)
    {
        var story = (await themes.LifeAsync(ctx.Profile, lang, ct)).FirstOrDefault(t => t.Id == id);
        if (story is null) return null;
        var told = story.Members.DistinctBy(m => m.Key).ToList();
        return new GlanceInputs(ctx, $"{story.Start:yyyy-MM-dd} → {story.End:yyyy-MM-dd}", story.Start, story.End, told, story.Members, [], []);
    }

    private async Task<GlanceInputs?> EventAsync(ProfileContext ctx, ViewBuilder views, string key, CancellationToken ct)
    {
        if (await FindAsync(ctx, key, ct) is not { } found) return null;
        var (target, around) = found;
        var related = around.Where(e => e.Id == target.Id || e.FactIds.Contains(target.Id) || target.FactIds.Contains(e.Id)
                || (e.Family != target.Family && e.SignalKeys.Intersect(target.SignalKeys).Any() && e.End >= target.Start && e.Start <= target.End))
            .Select(views.Event).DistinctBy(e => e.Key).OrderByDescending(e => e.Id == target.Id).Take(14).ToList();
        return new GlanceInputs(ctx, views.Event(target).Title, target.Start, target.End, related, related, [], []);
    }

    /// <summary>The event of a key, whatever window it is asked from, with the events around it.</summary>
    public async Task<(Event Event, IReadOnlyList<Event> Around)?> FindAsync(ProfileContext ctx, string key, CancellationToken ct)
    {
        var cut = key.LastIndexOf('-');
        if (cut < 0 || !DateOnly.TryParseExact(key[(cut + 1)..], "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) return null;
        var day = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var fine = (await timeline.ComputeAsync(ctx, day.AddDays(-1), day.AddDays(2), TimeSpan.FromHours(1), ct)).Events;
        // Another step may move the first peak over midnight (or it lies outside): the same rule and subject, the nearest.
        var prefix = key[..cut];
        Event? Nearest(IEnumerable<Event> list, double days) => list
            .Where(e => EventMatch.Key(e).StartsWith(prefix + "-", StringComparison.Ordinal))
            .Select(e => (e, d: Math.Abs(((e.Peaks.Count > 0 ? e.Peaks[0] : e.Start) - day).TotalDays)))
            .Where(x => x.d <= days || x.e.Start <= day.AddDays(1) && x.e.End >= day).OrderBy(x => x.d).Select(x => x.e).FirstOrDefault();
        var hit = fine.FirstOrDefault(e => EventMatch.Key(e) == key) ?? Nearest(fine, 2);
        if (hit is not null) return (hit, fine);
        var coarse = await spans.GetAsync(ctx, day);
        return Nearest(coarse, 15) is { } far ? (far, coarse) : null;
    }

    /// <summary>All the scheduler writes by itself, once: who the person is, then today. Everything else is on demand.</summary>
    public async Task EnsureCurrentAsync(Profile p, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        foreach (var (kind, subject) in new[] { ("self", "io"), ("day", Iso(factory.Create(p).LocalDate(now))) })
        {
            if (locks.Paused(NarrationLocks.Key(p.Id, kind, subject, Locales.Resolve(p.Language)), now)) continue;
            try { await EnsureAsync(p, kind, subject, p.Language, ct); }
            catch (NarratorException ex) { log.LogInformation("Narrator skipped {Kind} {Subject}: {Reason}", kind, subject, ex.Message); }
        }
    }
}

/// <summary>Once an hour writes the documents that are missing, when the narrator is configured.</summary>
public sealed class NarratorScheduler(IServiceProvider services, ILogger<NarratorScheduler> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken); }
        catch (OperationCanceledException) { return; }
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = services.CreateScope();
                var settings = await scope.ServiceProvider.GetRequiredService<LlmClient>().SettingsAsync(stoppingToken);
                if (settings.Enabled)
                    foreach (var p in await scope.ServiceProvider.GetRequiredService<DenderaDb>().Profiles.ToListAsync(stoppingToken))
                        await scope.ServiceProvider.GetRequiredService<GlanceService>().EnsureCurrentAsync(p, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "Narrator scheduler failed");
            }
            try { await Task.Delay(TimeSpan.FromHours(1), stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}

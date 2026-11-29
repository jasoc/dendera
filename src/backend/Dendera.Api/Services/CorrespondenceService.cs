using System.Collections.Concurrent;
using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Dendera.Core.Journal;
using Dendera.Core.Rules;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

public sealed record CorrespondenceView(string Id, string Family, string RuleKey, string? Subject, string? School, string Title, string Code, string CodeName, string Node,
    int Lag, double Effect, bool Worse, string Level, string LevelName, string Sentence, int DaysIn, int DaysHit, int DaysOut, int Episodes, int EpisodesHit,
    double MeanIn, double MeanOut, double P, double Q);

public sealed record SchoolScoreView(string School, int Hits, int Tests, double Lower, string Sentence);

public sealed record SuggestionView(string Id, string Title, string When, DateOnly From, DateOnly To, EventView Event, string Code, string Node, string Evidence, string Level,
    string LevelName, bool Mock, bool SeenBeforeWriting, double Share);

public sealed record OutcomeView(int Hits, int Misses);

/// <summary>What the journal says of the schools and of the facts, and what may be coming because of it.</summary>
public sealed class CorrespondenceService(DenderaDb db, JournalService journal, ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies,
    ContentStore content, TimeProvider clock)
{
    public const int AheadDays = 14, MaxSuggestions = 8, MaxDays = 730;
    private sealed record Analysis(IReadOnlyList<JournalEntry> Days, IReadOnlyDictionary<string, Exposure> Exposures, IReadOnlyList<Correspondence> Found,
        IReadOnlyList<SchoolScore> Schools, IReadOnlyDictionary<string, Event> Samples, int Predictions);
    private static readonly ConcurrentDictionary<string, (string Stamp, Task<Analysis> Task)> Cache = new();

    private async Task<Analysis> AnalyzeAsync(Profile p, bool clean, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        var n = await db.Observations.CountAsync(o => o.ProfileId == p.Id, ct);
        var edited = await db.Observations.Where(o => o.ProfileId == p.Id).SumAsync(o => o.Value + (o.Status == "rejected" ? 0.5 : o.Status == "edited" ? 0.25 : 0), ct);
        var last = await db.Observations.Where(o => o.ProfileId == p.Id).MaxAsync(o => (long?)o.Id, ct);
        var stamp = $"{n}:{edited}:{last}:{ctx.ScanKey}:{ctx.LocalDate(clock.GetUtcNow())}";
        var key = $"{db.Database.GetDbConnection().ConnectionString}:{p.Id}:{clean}";
        if (Cache.TryGetValue(key, out var hit) && hit.Stamp == stamp && !hit.Task.IsFaulted && !hit.Task.IsCanceled) return await hit.Task;
        var task = RunAsync(ctx, clean);
        Cache[key] = (stamp, task);
        return await task;
    }

    private async Task<Analysis> RunAsync(ProfileContext ctx, bool clean)
    {
        var p = ctx.Profile;
        var today = ctx.LocalDate(clock.GetUtcNow());
        var confounders = content.Journal.All.Where(x => x.Confounder).Select(x => x.Code).ToHashSet();
        var days = (await journal.ValuesAsync(p.Id, today.AddDays(-MaxDays), today, default))
            .Select(d => new JournalEntry(d.Key, d.Value.Where(v => !confounders.Contains(v.Key)).ToDictionary(v => v.Key, v => v.Value), d.Value.Any(v => v.Value > 0 && confounders.Contains(v.Key))))
            .Where(d => !clean || !d.Confounded).OrderBy(d => d.Date).ToList();
        var samples = new Dictionary<string, Event>();
        if (days.Count < Correspondences.MinDays) return new Analysis(days, new Dictionary<string, Exposure>(), [], [], samples, 0);
        var codes = days.SelectMany(d => d.Values.Keys).Distinct().Where(c => c != "other").ToList();

        // Explorations: every fact, by rule and by rule and subject, against every code.
        var facts = (await timeline.ComputeAsync(ctx, ctx.Midnight(days[0].Date), clock.GetUtcNow(), TimeSpan.FromHours(6), default)).Events
            .Where(e => e.Family == EventFamilies.Fact).ToList();
        ExposureSpan Span(Event e) => new(ctx.LocalDate(e.Start), ctx.LocalDate(e.End), null, EventMatch.Key(e));
        var exposures = new List<Exposure>();
        foreach (var rule in facts.GroupBy(e => e.RuleKey))
        {
            var subjects = rule.GroupBy(e => e.SubjectKey).ToList();
            void Add(string key, string? subject, IEnumerable<Event> list)
            {
                var all = list.ToList();
                samples[key] = all[^1];
                exposures.Add(new Exposure(key, "exploration", rule.Key, subject, null, null, codes, all.Select(Span).ToList()));
            }
            Add(rule.Key, subjects.Count == 1 ? subjects[0].Key : null, rule);
            if (subjects.Count > 1) foreach (var s in subjects) Add($"{rule.Key}#{s.Key}", s.Key, s);
        }

        // Predictions: each rule of each school, on the codes of the nodes it lands on, as it was registered.
        var rows = await db.Readings.AsNoTracking().Where(r => r.ProfileId == p.Id).ToListAsync();
        var byNode = content.Journal.All.Where(x => !x.Confounder).ToLookup(x => x.Node, x => x.Code);
        var nodes = BodyZones.Nodes.ToDictionary(x => x.Id);
        IEnumerable<string> CodesOn(string node)
        {
            var n = nodes.GetValueOrDefault(node);
            foreach (var id in new[] { node, n?.Seat, n?.Parent }) if (id is not null) foreach (var c in byNode[id]) yield return c;
        }
        foreach (var rule in rows.GroupBy(r => (r.RuleKey, r.Valence)))
        {
            var on = rule.SelectMany(r => r.Zones.Split(',', StringSplitOptions.RemoveEmptyEntries)).Distinct().SelectMany(CodesOn).Distinct().Where(codes.Contains).ToList();
            if (on.Count > 0)
                exposures.Add(new Exposure($"{rule.Key.RuleKey}|{rule.Key.Valence}", "prediction", rule.Key.RuleKey, null, rule.First().School, rule.Key.Valence, on,
                    rule.Select(r => new ExposureSpan(ctx.LocalDate(r.Start), ctx.LocalDate(r.End), r.CreatedAt)).ToList()));
        }
        return await Task.Run(() => new Analysis(days, exposures.DistinctBy(x => (x.Family, x.Key)).ToDictionary(x => $"{x.Family}|{x.Key}"),
            Correspondences.Analyze(days, exposures), Correspondences.Schools(days, exposures.Where(x => x.Family == "prediction"), content.Journal), samples, rows.Count));
    }

    private CorrespondenceView View(Correspondence c, Analysis a, ViewBuilder views, IReadOnlyDictionary<string, string> names)
    {
        var l = views.L;
        var parts = c.RuleKey.Split('/');
        var title = c.Family == "exploration" && a.Samples.TryGetValue(c.Key, out var sample) && c.Subject is not null
            ? views.Event(sample).Title : l.TryT($"rule.{parts[0]}.{parts[1]}.name") ?? c.RuleKey;
        var name = names.GetValueOrDefault(c.Code, c.Code);
        var worse = content.Journal.Find(c.Code)?.Worse * c.Effect > 0;
        var sentence = l.T(c.Effect > 0 ? "correspondence.more" : "correspondence.less", ("code", name), ("title", title), ("hits", c.DaysHit), ("days", c.DaysIn), ("lag", c.Lag));
        return new CorrespondenceView(c.Id, c.Family, c.RuleKey, c.Subject, c.School, title, c.Code, name, content.Journal.Find(c.Code)?.Node ?? "vitality", c.Lag, c.Effect, worse,
            c.Level ?? "", l.T($"correspondence.level.{c.Level}"), sentence, c.DaysIn, c.DaysHit, c.DaysOut, c.Episodes, c.EpisodesHit,
            Math.Round(c.MeanIn, 2), Math.Round(c.MeanOut, 2), Math.Round(c.P, 4), Math.Round(c.Q, 4));
    }

    private async Task<IReadOnlyDictionary<string, string>> NamesAsync(Profile p, Localizer l, CancellationToken ct) =>
        (await journal.VocabularyAsync(p, l, ct)).ToDictionary(v => v.Code, v => v.Name);

    /// <summary>One line per code and rule: the same thing said by a rule and by its only busy subject is kept once (the stronger).</summary>
    private static IEnumerable<Correspondence> Told(Analysis a) => a.Found.Where(c => c.Level is not null).DistinctBy(c => (c.Family, c.RuleKey, c.Code));

    public async Task<object> ReportAsync(Profile p, bool clean, string lang, CancellationToken ct)
    {
        var a = await AnalyzeAsync(p, clean, ct);
        var l = content.For(lang);
        var views = new ViewBuilder(l, content.Book, FrequencyTable.Empty);
        var names = await NamesAsync(p, l, ct);
        return new
        {
            days = a.Days.Count, needed = Correspondences.MinDays, predictions = a.Predictions, confounded = a.Days.Count(d => d.Confounded),
            items = Told(a).Take(60).Select(c => View(c, a, views, names)).ToList(),
            schools = a.Schools.Select(s => new SchoolScoreView(s.School, s.Hits, s.Tests, s.Lower,
                l.T("correspondence.school", ("hits", s.Hits), ("tests", s.Tests), ("percent", Math.Round(100.0 * s.Hits / s.Tests))))).ToList(),
        };
    }

    public async Task<object?> DetailAsync(Profile p, string id, bool clean, string lang, CancellationToken ct)
    {
        var a = await AnalyzeAsync(p, clean, ct);
        if (a.Found.FirstOrDefault(c => c.Id == id && c.Level is not null) is not { } found || !a.Exposures.TryGetValue($"{found.Family}|{found.Key}", out var x)) return null;
        var l = content.For(lang);
        var view = View(found, a, new ViewBuilder(l, content.Book, FrequencyTable.Empty), await NamesAsync(p, l, ct));
        var quotes = (await db.Observations.AsNoTracking().Where(o => o.ProfileId == p.Id && o.Code == found.Code && o.Quote != null && o.Status != "rejected").ToListAsync(ct)).ToLookup(o => o.Date);
        return new
        {
            item = view,
            episodes = Correspondences.Episodes(a.Days, x, found).OrderByDescending(e => e.From).Take(40).Select(e => new
            {
                e.From, e.To, mean = Math.Round(e.Mean, 2), e.Hit,
                quotes = Enumerable.Range(0, Math.Min(60, e.To.DayNumber - e.From.DayNumber + 1)).Select(e.From.AddDays).SelectMany(d => quotes[d]).Take(4).Select(o => new { o.Date, o.Quote, o.Value }),
            }),
        };
    }

    /// <summary>What may come: the correspondences whose fact (or reading) is here or arrives within two weeks. Registered, then scored.</summary>
    public async Task<(IReadOnlyList<SuggestionView> List, OutcomeView Score, int Days)> SuggestionsAsync(Profile p, string lang, bool shown, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        var now = clock.GetUtcNow();
        var today = ctx.LocalDate(now);
        var a = await AnalyzeAsync(p, false, ct);
        var l = content.For(lang);
        var views = new ViewBuilder(l, content.Book, await frequencies.GetAsync(ctx));
        var names = await NamesAsync(p, l, ct);
        var rows = await db.Predictions.Where(x => x.ProfileId == p.Id).ToListAsync(ct);
        Score(rows, a.Days, today);
        var written = await db.JournalTexts.AsNoTracking().Where(t => t.ProfileId == p.Id && t.Source == "user" && t.Date >= today).Select(t => new { t.Date, t.CreatedAt }).ToListAsync(ct);

        var list = new List<(double Weight, SuggestionView View, JournalPrediction Row)>();
        var told = Told(a).ToList();
        if (told.Count > 0)
        {
            var events = (await timeline.ComputeAsync(ctx, now, now.AddDays(AheadDays), TimeSpan.FromHours(3), ct)).Events.ToLookup(e => e.RuleKey);
            foreach (var c in told)
            {
                // Something worth a word: a symptom or a mood that gets worse (or a good thing that comes).
                var param = content.Journal.Find(c.Code);
                if (param is { AbsentWhenSilent: true } && c.Effect < 0) continue;
                // What is there almost every day announces nothing.
                if (c.DaysIn > 0.6 * (c.DaysIn + c.DaysOut)) continue;
                var e = events[c.RuleKey].Where(x => c.Subject is null || x.SubjectKey == c.Subject)
                    .Where(x => c.Family == "exploration" || c.Key.EndsWith("|" + x.Valence, StringComparison.Ordinal))
                    .OrderBy(x => x.Start > now ? x.Start : now).ThenByDescending(x => x.Weight).FirstOrDefault(x => x.End >= now.AddDays(-c.Lag));
                if (e is null) continue;
                var from = Max(ctx.LocalDate(e.Start).AddDays(c.Lag), today);
                var to = Min(ctx.LocalDate(e.End).AddDays(c.Lag), today.AddDays(AheadDays));
                if (from > to) continue;
                var key = EventMatch.Key(e);
                var row = rows.FirstOrDefault(x => x.CorrespondenceId == c.Id && x.EventKey == key);
                if (row is null)
                {
                    db.Predictions.Add(row = new JournalPrediction { ProfileId = p.Id, CorrespondenceId = c.Id, EventKey = key, Code = c.Code, From = from, To = to, Level = c.Level!, CreatedAt = now });
                    rows.Add(row);
                }
                list.Add(((c.Level == Correspondences.Solid ? 3 : c.Level == Correspondences.Match ? 2 : 1) + Math.Abs(c.Effect), Say(c, e, from, to, row), row));
            }
        }
        var top = list.OrderByDescending(x => x.Weight).DistinctBy(x => (x.View.Code, x.View.Event.Key)).GroupBy(x => x.View.Code).SelectMany(g => g.Take(2))
            .OrderByDescending(x => x.Weight).Take(MaxSuggestions).ToList();
        // Only what is shown is a prediction.
        foreach (var x in list.Where(x => x.Row.Id == 0 && !top.Contains(x))) { if (db.Entry(x.Row).State == EntityState.Added && top.All(t => t.Row != x.Row)) db.Entry(x.Row).State = EntityState.Detached; }
        if (shown) foreach (var x in top) x.Row.FirstShownAt ??= now;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); } // another request registered the same ones first
        return (top.Select(x => x.View).ToList(), new OutcomeView(rows.Count(x => x.Outcome == "hit"), rows.Count(x => x.Outcome == "miss")), a.Days.Count);

        SuggestionView Say(Correspondence c, Event e, DateOnly from, DateOnly to, JournalPrediction row)
        {
            var name = names.GetValueOrDefault(c.Code, c.Code);
            var up = c.Effect > 0;
            var when = from == today ? (to == today ? l.T("suggestion.today") : l.T("suggestion.until", ("to", to.ToString("d/M")))) : l.T("suggestion.from", ("from", from.ToString("d/M")), ("to", to.ToString("d/M")));
            return new SuggestionView(c.Id, l.T(up ? "suggestion.more" : "suggestion.less", ("code", name)), when, from, to, views.Event(e), c.Code,
                content.Journal.Find(c.Code)?.Node ?? "vitality", l.T("suggestion.evidence", ("hits", c.DaysHit), ("days", c.DaysIn)), c.Level!, l.T($"correspondence.level.{c.Level}"),
                row.Mock, row.FirstShownAt is { } seen && written.Any(t => t.Date >= from && t.Date <= to && t.CreatedAt > seen), c.DaysIn == 0 ? 0 : (double)c.DaysHit / c.DaysIn);
        }
        static DateOnly Max(DateOnly x, DateOnly y) => x > y ? x : y;
        static DateOnly Min(DateOnly x, DateOnly y) => x < y ? x : y;
    }

    /// <summary>After the window: did it come? No journal in the window = no score.</summary>
    private void Score(IEnumerable<JournalPrediction> rows, IReadOnlyList<JournalEntry> days, DateOnly today)
    {
        foreach (var r in rows.Where(r => r.Outcome is null && r.To < today))
        {
            var inside = days.Where(d => d.Date >= r.From && d.Date <= r.To && d.Values.ContainsKey(r.Code)).Select(d => d.Values[r.Code]).ToList();
            var usual = days.Where(d => d.Values.ContainsKey(r.Code)).Select(d => d.Values[r.Code]).DefaultIfEmpty(0).Average();
            r.Outcome = inside.Count == 0 ? "unknown" : inside.Any(v => v > usual) ? "hit" : "miss";
        }
    }
}

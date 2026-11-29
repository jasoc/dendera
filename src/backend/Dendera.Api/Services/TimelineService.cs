using Dendera.Api.Data;
using Dendera.Core.Events;
using Dendera.Core.Readings;
using Dendera.Core.Signals;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

public sealed record CoverageInfo(string Influence, string Status, DateTimeOffset? From, DateTimeOffset? To);

public sealed record TimelineResult(
    DateTimeOffset From,
    DateTimeOffset To,
    TimeSpan Step,
    IReadOnlyList<SignalTrack> Tracks,
    IReadOnlyList<Event> Events,
    IReadOnlyList<SourceStatus> Sources,
    IReadOnlyList<CoverageInfo> Coverage,
    Func<DateTimeOffset, IReadOnlyList<Signal>> ActiveAt);

/// <summary>
/// One computation for a window: collect every influence on evenly spaced frames, run the event engine (on a wider
/// window, so events crossing the edges keep their real start, end and peaks), keep the curves worth drawing, say
/// which influences cover the window, and snapshot the readings that touch today or later (predictions).
/// </summary>
public sealed class TimelineService(SignalHub hub, DenderaDb db, TimeProvider clock, ContentStore content, SpanService spans)
{
    /// <summary>Kinds drawn as curves in the timeline; the others are shown as events (transits, gates…).</summary>
    public static readonly IReadOnlySet<string> CurveKinds = new HashSet<string>
    {
        SignalKinds.Placement, SignalKinds.LunarPhase, SignalKinds.LunarDistance, SignalKinds.Photoperiod,
        SignalKinds.RetrogradeCount, SignalKinds.Geomagnetic, SignalKinds.Pressure, SignalKinds.PressureChange,
        SignalKinds.Temperature, SignalKinds.TemperatureSwing, SignalKinds.Humidity, SignalKinds.Wind,
        SignalKinds.Schumann, SignalKinds.SolarWind, SignalKinds.ImfBz, SignalKinds.XrayFlare, SignalKinds.AirQuality,
        SignalKinds.Pollen, SignalKinds.Uv,
    };

    public const int MaxFrames = 1600;

    /// <summary>A step that keeps a window within <see cref="MaxFrames"/> and fine enough for what it shows.</summary>
    public static TimeSpan StepFor(DateTimeOffset from, DateTimeOffset to)
    {
        var days = (to - from).TotalDays;
        TimeSpan[] steps =
        [
            TimeSpan.FromHours(1), TimeSpan.FromHours(3), TimeSpan.FromHours(6), TimeSpan.FromHours(12),
            TimeSpan.FromDays(1), TimeSpan.FromDays(2), TimeSpan.FromDays(4), TimeSpan.FromDays(7), TimeSpan.FromDays(14),
            TimeSpan.FromDays(30),
        ];
        foreach (var s in steps)
            if (days / s.TotalDays <= 400) return s;
        return steps[^1];
    }

    public static DateTimeOffset Align(DateTimeOffset t, TimeSpan step)
    {
        var u = t.ToUniversalTime().UtcTicks;
        var unit = step >= TimeSpan.FromDays(1) ? TimeSpan.FromDays(1).Ticks : step.Ticks;
        return new DateTimeOffset(u - u % unit, TimeSpan.Zero);
    }

    public async Task<TimelineResult> ComputeAsync(
        ProfileContext ctx, DateTimeOffset from, DateTimeOffset to, TimeSpan? stepOverride, CancellationToken ct)
    {
        var step = stepOverride ?? StepFor(from, to);
        from = Align(from, step);
        // Events are computed on a wider window: a transit that started a month ago keeps its start and its peaks.
        var margin = TimeSpan.FromDays(Math.Clamp((to - from).TotalDays * 0.25, step.TotalDays * 4, 180));
        var frames = new List<DateTimeOffset>();
        for (var t = Align(from - margin, step); t <= to + margin; t += step) frames.Add(t);
        while (frames.Count > MaxFrames * 2) // a very fine step on a long window: thin the margin out
        {
            margin /= 2;
            frames = frames.Where(t => t >= from - margin && t <= to + margin).ToList();
        }

        var p = ctx.Profile;
        var bundle = await hub.CollectAsync(frames, p.CurrentLatitude, p.CurrentLongitude, ctx.Natal, ct,
            await IllnessOnsets(ctx, ct));
        var active = bundle.ActiveAt();
        var events = EventSession.Run(ctx.Rules, ctx.Schools, step, frames.Select(t => (t, active(t))));
        // A fine window cuts the long events: they take their real edges from the coarse pass.
        if (step <= TimeSpan.FromHours(3))
            events = Spans.Widen(events, await spans.GetAsync(ctx, from + (to - from) / 2), frames[0], frames[^1], SpanService.Step);
        events = Spans.Link(events);

        var visible = events.Where(e => e.End >= from && e.Start <= to).ToList();
        var tracks = Tracks.From(bundle.All.Where(s => CurveKinds.Contains(s.Kind) && s.At >= from && s.At <= to));
        var now = clock.GetUtcNow();
        await SnapshotAsync(ctx, visible, step, now, ct);

        // Active signals at any instant of the window: the nearest frame at or before it.
        IReadOnlyList<Signal> ActiveAt(DateTimeOffset t)
        {
            var frame = frames.LastOrDefault(f => f <= t, frames[0]);
            return active(frame);
        }
        return new TimelineResult(from, to, step, tracks, visible, bundle.Sources, await CoverageAsync(from, to, now, ct), ActiveAt);
    }

    /// <summary>Which influences can answer for the window, fully, partly or not at all.</summary>
    public async Task<IReadOnlyList<CoverageInfo>> CoverageAsync(DateTimeOffset from, DateTimeOffset to, DateTimeOffset now, CancellationToken ct)
    {
        var stored = await db.Samples.GroupBy(s => s.Source).Select(g => new { g.Key, Min = g.Min(s => s.At) }).ToListAsync(ct);
        var storedFrom = stored.ToDictionary(s => s.Key, s => DateTimeOffset.FromUnixTimeSeconds(s.Min));
        return hub.Providers.Select(pr =>
        {
            var cov = pr.Info.Covers;
            DateTimeOffset? sf = storedFrom.TryGetValue(pr.Source, out var v) ? v : null;
            var (a, b) = cov.RangeAt(now, sf);
            return new CoverageInfo(pr.Source, cov.For(from, to, now, sf), a, b);
        }).ToList();
    }

    /// <summary>
    /// Stores the readings that touch today or the future the first time they are computed: those are predictions.
    /// The same reading computed again widens its row and keeps its first <see cref="ReadingSnapshot.CreatedAt"/>.
    /// A coarse step stores only what it sees well (four frames or more).
    /// </summary>
    private async Task SnapshotAsync(ProfileContext ctx, IReadOnlyList<Event> events, TimeSpan step, DateTimeOffset now, CancellationToken ct)
    {
        var today = new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero);
        var readings = events.Where(e => e.Family == EventFamilies.Reading && e.End >= today && !e.OpenStart
            && (step <= TimeSpan.FromHours(3) || e.End - e.Start >= step * 4)).DistinctBy(r => r.Id).ToList();
        if (readings.Count == 0) return;
        var rules = readings.Select(r => r.RuleKey).Distinct().ToList();
        var stored = (await db.Readings.Where(r => r.ProfileId == ctx.Profile.Id && rules.Contains(r.RuleKey)).ToListAsync(ct))
            .ToLookup(r => (r.RuleKey, r.SubjectKey));
        var ids = stored.SelectMany(g => g).Select(r => r.EventId).ToHashSet();
        var added = new List<ReadingSnapshot>();
        foreach (var r in readings)
        {
            var known = stored[(r.RuleKey, r.SubjectKey)].Concat(added).FirstOrDefault(s => EventMatch.Same(s, r, step));
            if (known is not null)
            {
                if (r.Start < known.Start) known.Start = r.Start;
                if (r.End > known.End) known.End = r.End;
            }
            else if (ids.Add(r.Id))
                added.Add(new ReadingSnapshot
                {
                    ProfileId = ctx.Profile.Id, EventId = r.Id, RuleKey = r.RuleKey, SubjectKey = r.SubjectKey, School = r.Owner,
                    RuleVersion = content.Book.School(r.Owner)?.Version ?? "", Start = r.Start, End = r.End,
                    Valence = r.Valence ?? "", Zones = string.Join(',', r.Zones), Weight = r.Weight, CreatedAt = now,
                });
        }
        db.Readings.AddRange(added);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); } // another request stored the same readings first
    }

    /// <summary>Onsets of malaise recorded in the journal (local time of the current place → UTC), for the decumbiture.</summary>
    public async Task<IReadOnlyList<DateTimeOffset>> IllnessOnsets(ProfileContext ctx, CancellationToken ct)
    {
        var id = ctx.Profile.Id;
        var days = await db.Journal.Where(j => j.ProfileId == id && j.IllnessOnset != null)
            .Select(j => new { j.Date, j.IllnessOnset }).ToListAsync(ct);
        return days.Select(d =>
        {
            var local = d.Date.ToDateTime(d.IllnessOnset!.Value);
            return new DateTimeOffset(local, ctx.CurrentOffset(new DateTimeOffset(local, TimeSpan.Zero))).ToUniversalTime();
        }).OrderBy(t => t).ToList();
    }
}

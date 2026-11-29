namespace Dendera.Core.Events;

/// <summary>An event as a text told it (kept with the version).</summary>
public sealed record ToldEvent(string RuleKey, string SubjectKey, string Title, DateTimeOffset Start, DateTimeOffset End,
    IReadOnlyList<DateTimeOffset> Peaks, int Tier) : IMatchable;

/// <summary>How far an event may move before the text about it is out of date, and how far it may be found again.</summary>
public sealed record GlanceTolerance(TimeSpan Move, TimeSpan Gap)
{
    public static GlanceTolerance For(string kind) => kind switch
    {
        "day" => new(TimeSpan.FromHours(6), TimeSpan.FromHours(36)),
        "week" => new(TimeSpan.FromHours(24), TimeSpan.FromHours(72)),
        "month" => new(TimeSpan.FromHours(48), TimeSpan.FromDays(5)),
        "chapter" or "self" => new(TimeSpan.FromDays(30), TimeSpan.FromDays(60)),
        _ => new(TimeSpan.FromDays(7), TimeSpan.FromDays(15)), // year, story, event
    };
}

/// <param name="Kind">gone, new, moved, schools, profile.</param>
/// <param name="Title">The event's title (empty for schools and profile).</param>
/// <param name="At">For "moved", where the edge or peak is now.</param>
public sealed record GlanceReason(string Kind, string Title = "", DateTimeOffset? At = null);

/// <summary>
/// Why a text is out of date: what it told against what happens now. Frequency, age, rule texts and the journal never
/// count: only events that vanished, appeared high in the ranking or moved, and the person's choice of schools or data.
/// </summary>
public static class GlanceDiff
{
    public const int MaxReasons = 5;

    /// <param name="all">Every event of the period now.</param>
    /// <param name="ranked">What would be told today, strongest first: only its first half can make a text stale.</param>
    public static IReadOnlyList<GlanceReason> Compare(
        IReadOnlyList<ToldEvent> told, IReadOnlyList<ToldEvent> all, IReadOnlyList<ToldEvent> ranked, GlanceTolerance tolerance,
        DateTimeOffset from, DateTimeOffset to, bool schoolsChanged, bool profileChanged)
    {
        var reasons = new List<GlanceReason>();
        if (profileChanged) reasons.Add(new("profile"));
        if (schoolsChanged) reasons.Add(new("schools"));

        var pairs = EventMatch.Pair(told, all, tolerance.Gap);
        var found = pairs.Select(p => p.A).ToHashSet(ReferenceEqualityComparer.Instance);
        reasons.AddRange(told.Where(t => !found.Contains(t)).Select(t => new GlanceReason("gone", t.Title)));
        foreach (var (a, b) in pairs)
            if (Moved(a, b, tolerance.Move, from, to) is { } at) reasons.Add(new("moved", b.Title, at));

        var half = (ranked.Count + 1) / 2;
        reasons.AddRange(ranked.Take(half).Where(r => !told.Any(t => EventMatch.Same(t, r, tolerance.Gap)))
            .Select(r => new GlanceReason("new", r.Title, r.Start)));
        return reasons.Take(MaxReasons).ToList();
    }

    /// <summary>The new place of an edge or peak of the period that moved more than the tolerance; null when none did.</summary>
    private static DateTimeOffset? Moved(ToldEvent a, ToldEvent b, TimeSpan move, DateTimeOffset from, DateTimeOffset to)
    {
        bool Inside(DateTimeOffset t) => t >= from && t <= to;
        bool Far(DateTimeOffset x, DateTimeOffset y) => (x - y).Duration() > move && (Inside(x) || Inside(y));
        // Peaks first (they are what a text dates), matched to the nearest one.
        foreach (var p in a.Peaks.Where(Inside))
            if (b.Peaks.Count > 0 && b.Peaks.MinBy(q => (q - p).Duration()) is var near && Far(p, near)) return near;
        foreach (var q in b.Peaks.Where(Inside))
            if (a.Peaks.Count > 0 && a.Peaks.MinBy(p => (p - q).Duration()) is var near && Far(near, q)) return q;
        if (Far(a.Start, b.Start)) return b.Start;
        return Far(a.End, b.End) ? b.End : null;
    }
}

namespace Dendera.Core.Events;

/// <summary>A crowded season of a life: the stretch where many slow transits to the natal chart run together.</summary>
/// <param name="Id">A proposal: a stored story keeps its own (<see cref="Themes.Continues"/>).</param>
/// <param name="Members">The transits of the season, the heaviest first.</param>
public sealed record Theme(string Id, IReadOnlyList<Event> Members, DateTimeOffset Start, DateTimeOffset End, double Score);

/// <summary>
/// The seasons of a life, deterministically: at every moment the running transits of Saturn, Uranus, Neptune and Pluto to
/// natal points are weighed; a season is where the weight stays among the highest of the whole life. One season is one
/// story with everything in it, not one story per planet. The narrator only writes it.
/// </summary>
public static class Themes
{
    public const string IdPrefix = "era-";
    private static readonly TimeSpan Step = TimeSpan.FromDays(14), Bridge = TimeSpan.FromDays(100), Shortest = TimeSpan.FromDays(90);
    /// <summary>A moment is crowded when it weighs more than three quarters of the life.</summary>
    private const double Quantile = 0.75;

    /// <summary>How much a slow transit to a natal point weighs (0 = it is not one).</summary>
    public static double Weight(Event e)
    {
        if (e.Rule != "transit") return 0;
        var body = e.Subjects.GetValueOrDefault("transitBody") switch { "pluto" or "neptune" or "uranus" => 3.0, "saturn" => 2, _ => 0 };
        return body * e.Subjects.GetValueOrDefault("aspect") switch { "conjunction" => 1.5, "opposition" or "square" => 1.2, "trine" => 0.7, "sextile" => 0.5, _ => 0 };
    }

    /// <param name="life">The facts of the whole life (<c>FrequencyService.LifeEventsAsync</c>), with their true spans.</param>
    public static IReadOnlyList<Theme> Build(IEnumerable<Event> life)
    {
        var slow = life.Select(e => (Event: e, Weight: Weight(e))).Where(x => x.Weight > 0).ToList();
        if (slow.Count == 0) return [];
        var (from, to) = (slow.Min(x => x.Event.Start), slow.Max(x => x.Event.End));
        var moments = new List<(DateTimeOffset At, double Weight)>();
        for (var t = from; t <= to; t += Step) moments.Add((t, slow.Where(x => x.Event.ActiveAt(t)).Sum(x => x.Weight)));
        var threshold = moments.Select(m => m.Weight).Order().ElementAt((int)(moments.Count * Quantile));

        var runs = new List<(DateTimeOffset From, DateTimeOffset To)>();
        foreach (var (at, weight) in moments.Where(m => m.Weight >= threshold && m.Weight > 0))
            if (runs.Count > 0 && at - runs[^1].To <= Bridge) runs[^1] = (runs[^1].From, at);
            else runs.Add((at, at));

        return runs.Where(r => r.To - r.From >= Shortest).Select(r =>
        {
            // In the season: what is exact inside it, or runs through most of it.
            var members = slow.Where(x => x.Event.Peaks.Any(p => p >= r.From && p <= r.To) || Overlap(x.Event, r) >= (r.To - r.From) * 0.5)
                .OrderByDescending(x => x.Weight).ThenBy(x => x.Event.Start).Select(x => x.Event).ToList();
            var key = string.Join(';', members.Select(e => $"{e.RuleKey}|{e.SubjectKey}").Order(StringComparer.Ordinal)) + "@" + r.From.ToString("yyyyMM");
            return new Theme(IdPrefix + EventMatch.Fnv(key), members, r.From, r.To, Math.Round(members.Sum(Weight), 1));
        }).Where(t => t.Members.Count > 0).ToList();
    }

    private static TimeSpan Overlap(Event e, (DateTimeOffset From, DateTimeOffset To) r)
    {
        var a = e.Start > r.From ? e.Start : r.From;
        var b = e.End < r.To ? e.End : r.To;
        return b > a ? b - a : TimeSpan.Zero;
    }

    /// <summary>The moving bodies a fact is about.</summary>
    public static HashSet<string> BodiesOf(Event e) =>
        e.Subjects.Where(s => s.Key is "body" or "transitBody" or "bodyA" or "bodyB").SelectMany(s => s.Value.Split(',')).ToHashSet();

    /// <summary>The stored story a theme continues: it shares a body and at least half of the members of the smaller set.</summary>
    public static string? Continues(Theme theme, IEnumerable<(string Id, IReadOnlyList<string> Bodies, IReadOnlyList<ToldEvent> Members)> stored)
    {
        var bodies = theme.Members.SelectMany(BodiesOf).ToHashSet();
        var members = theme.Members.ToList();
        return stored.Where(s => s.Id.StartsWith(IdPrefix, StringComparison.Ordinal) && bodies.Overlaps(s.Bodies))
            .Select(s => (s.Id, shared: EventMatch.Pair(members, s.Members, TimeSpan.FromDays(10)).Count, smaller: Math.Min(members.Count, s.Members.Count)))
            .Where(x => x.smaller > 0 && x.shared * 2 >= x.smaller)
            .OrderByDescending(x => x.shared).ThenBy(x => x.Id, StringComparer.Ordinal)
            .Select(x => x.Id).FirstOrDefault();
    }
}

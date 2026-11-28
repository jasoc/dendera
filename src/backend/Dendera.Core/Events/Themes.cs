namespace Dendera.Core.Events;

/// <summary>A long story made of several big facts that share planets or natal points over the same months.</summary>
/// <param name="Id">Stable while its members stay the same (their rules and subjects, and the month it starts).</param>
public sealed record Theme(string Id, IReadOnlyList<Event> Members, DateTimeOffset Start, DateTimeOffset End, double Score);

/// <summary>
/// Groups the epoch and season facts into themes, deterministically: two facts belong together when their spans
/// overlap (or nearly) and they share a moving body (Pluto's station and Pluto on the Midheaven): one story per slow
/// planet at work. Natal points do not glue (Neptune and Pluto on the same Midheaven are two stories). The narrator
/// only writes the cards of the strongest themes; it never decides what matters.
/// </summary>
public static class Themes
{
    /// <summary>Background facts that last years and would glue everything together.</summary>
    private static readonly HashSet<string> Background = ["ingress", "dasha-period", "profection-year", "septennial", "jing-cycle", "hd-gate", "solar-term"];

    public static IReadOnlyList<Theme> Build(IEnumerable<(Event Event, int Tier, double Score)> ranked, int max = 4)
    {
        var big = ranked.Where(x => x.Tier <= Hierarchy.Season && x.Event.Family == EventFamilies.Fact && !Background.Contains(x.Event.Rule))
            .ToList();
        var parent = Enumerable.Range(0, big.Count).ToArray();
        int Find(int i) => parent[i] == i ? i : parent[i] = Find(parent[i]);
        var tokens = big.Select(x => Tokens(x.Event)).ToList();
        var gap = TimeSpan.FromDays(30);
        for (var i = 0; i < big.Count; i++)
        for (var j = i + 1; j < big.Count; j++)
        {
            var a = big[i].Event;
            var b = big[j].Event;
            if (a.Start - gap > b.End || b.Start - gap > a.End) continue;
            if (tokens[i].Overlaps(tokens[j])) parent[Find(i)] = Find(j);
        }
        return big.Select((x, i) => (x, root: Find(i)))
            .GroupBy(t => t.root)
            .Select(g =>
            {
                var members = g.OrderByDescending(t => t.x.Score).Select(t => t.x).ToList();
                var events = members.Select(m => m.Event).ToList();
                var first = events.SelectMany(e => e.Peaks).DefaultIfEmpty(events.Min(e => e.Start)).Min();
                var key = string.Join(';', events.Select(e => $"{e.RuleKey}|{e.SubjectKey}").Order(StringComparer.Ordinal)) + "@" + first.ToString("yyyyMM");
                var score = members.Take(3).Sum(m => m.Score) + (members.Any(m => m.Tier == Hierarchy.Epoch) ? 50 : 0);
                return new Theme("theme-" + Fnv(key), events, events.Min(e => e.Start), events.Max(e => e.End), Math.Round(score, 1));
            })
            .OrderByDescending(t => t.Score)
            .Take(max)
            .ToList();
    }

    private static HashSet<string> Tokens(Event e)
    {
        var set = new HashSet<string>();
        // Facts about several planets at once (a sky aspect, the stations cluster) would bridge every story: alone.
        if (e.Rule is "sky-aspect" or "stations-cluster" or "retrograde-crowd") return set;
        foreach (var (k, v) in e.Subjects)
        {
            if (k is "body" or "transitBody" or "bodyA" or "bodyB") foreach (var b in v.Split(',')) set.Add(b);
        }
        return set;
    }

    private static string Fnv(string s)
    {
        var h = 14695981039346656037UL;
        foreach (var c in s) h = (h ^ c) * 1099511628211UL;
        return h.ToString("x16");
    }
}

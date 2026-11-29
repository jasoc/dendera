namespace Dendera.Core.Events;

/// <summary>Pure steps that give events computed on a short window their real span and their links.</summary>
public static class Spans
{
    /// <summary>
    /// Events cut by the window take start, end, outer peaks and open flags from their coarse span (the same rule and
    /// subject computed on a window of years); ids follow, and the fact ids of readings are remapped.
    /// </summary>
    public static IReadOnlyList<Event> Widen(IReadOnlyList<Event> fine, IReadOnlyList<Event> coarse, DateTimeOffset from, DateTimeOffset to, TimeSpan gap)
    {
        var byKey = coarse.ToLookup(e => (e.RuleKey, e.SubjectKey));
        var ids = new Dictionary<string, string>();
        var widened = new List<Event>();
        foreach (var e in fine)
        {
            var c = byKey[(e.RuleKey, e.SubjectKey)].Where(x => EventMatch.Same(x, e, gap))
                .MaxBy(x => Math.Min(x.End.UtcTicks, e.End.UtcTicks) - Math.Max(x.Start.UtcTicks, e.Start.UtcTicks));
            var left = c is not null && (e.OpenStart || c.Start < from) && c.Start < e.Start;
            var right = c is not null && (e.OpenEnd || c.End > to) && c.End > e.End;
            if (c is null || !left && !right && !e.OpenStart && !e.OpenEnd) { widened.Add(e); continue; }
            var w = e with
            {
                Start = left ? c.Start : e.Start,
                End = right ? c.End : e.End,
                OpenStart = left ? c.OpenStart : e.OpenStart && c.OpenStart,
                OpenEnd = right ? c.OpenEnd : e.OpenEnd && c.OpenEnd,
                Peaks = c.Peaks.Where(p => p < from || p > to).Concat(e.Peaks).Order().ToList(),
            };
            w = w with { Id = EventSession.IdOf(w) };
            ids[e.Id] = w.Id;
            widened.Add(w);
        }
        return widened.DistinctBy(e => e.Id)
            .Select(e => e.FactIds.Any(ids.ContainsKey) ? e with { FactIds = e.FactIds.Select(f => ids.GetValueOrDefault(f, f)).Distinct().ToList() } : e)
            .ToList();
    }

    /// <summary>Readings without a fact get the facts built on the same signals at the same time (the largest overlaps).</summary>
    public static IReadOnlyList<Event> Link(IReadOnlyList<Event> events, int max = 3)
    {
        var facts = events.Where(e => e.Family == EventFamilies.Fact)
            .SelectMany(f => f.SignalKeys.Select(k => (k, f))).ToLookup(x => x.k, x => x.f);
        return events.Select(e =>
        {
            if (e.Family != EventFamilies.Reading || e.FactIds.Count > 0) return e;
            var linked = e.SignalKeys.SelectMany(k => facts[k]).DistinctBy(f => f.Id)
                .Where(f => f.Start <= e.End && f.End >= e.Start)
                .OrderByDescending(f => Math.Min(f.End.UtcTicks, e.End.UtcTicks) - Math.Max(f.Start.UtcTicks, e.Start.UtcTicks))
                .ThenBy(f => f.Id, StringComparer.Ordinal).Take(max).Select(f => f.Id).ToList();
            return linked.Count == 0 ? e : e with { FactIds = linked };
        }).ToList();
    }
}

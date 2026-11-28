namespace Dendera.Core.Events;

/// <summary>How often an event of this rule and these subjects happens to the person.</summary>
/// <param name="Count">Occurrences found in the scanned life (0 = never, besides this one).</param>
/// <param name="Years">Length of the scanned life.</param>
/// <param name="EveryDays">The period in days (from the rule for fast phenomena, otherwise Years / Count).</param>
public sealed record EventFrequency(int Count, double Years, double? EveryDays)
{
    /// <summary>Once (or never) in the scanned life.</summary>
    public bool OnceInALife => EveryDays is null && Count <= 1;
}

/// <summary>
/// Occurrences per (rule, subject) over a person's life, from an <see cref="EventSession"/> run on a lifetime of pure
/// signals (the sky and the calendars, which can be computed for any date). Weather and other measured feeds are not
/// in it: their events have no frequency yet.
/// </summary>
public sealed class FrequencyTable(IReadOnlyDictionary<string, int> counts, double years)
{
    public static readonly FrequencyTable Empty = new(new Dictionary<string, int>(), 0);

    public double Years { get; } = years;
    public int Size => counts.Count;

    public static string KeyOf(string ruleKey, string subjectKey) => $"{ruleKey}#{subjectKey}";

    public static FrequencyTable From(IEnumerable<Event> lifeEvents, double years) =>
        new(lifeEvents.GroupBy(e => KeyOf(e.RuleKey, e.SubjectKey)).ToDictionary(g => g.Key, g => g.Count()), years);

    /// <param name="rule">The rule, for its known period (<see cref="EventRule.EveryDays"/>).</param>
    public EventFrequency? Of(Event e, EventRule? rule)
    {
        if (rule?.EveryDays is { } every) return new EventFrequency(0, Years, every);
        if (Years <= 0) return null;
        if (!counts.TryGetValue(KeyOf(e.RuleKey, e.SubjectKey), out var n)) return null;
        return new EventFrequency(n, Years, n > 1 ? Years * 365.25 / n : null);
    }
}

namespace Dendera.Core.Events;

/// <summary>
/// How much an event matters, decided by rules and not by the narrator: a <b>tier</b> (1 epoch, 2 season, 3 days,
/// 4 detail) and a <b>score</b> to sort inside a tier. Rarity counts most, then being personal (it touches a natal
/// point), then how long it lasts, an exact peak, and the rule's weight.
/// </summary>
public static class Hierarchy
{
    public const int Epoch = 1, Season = 2, Days = 3, Detail = 4;

    public static (int Tier, double Score) Rank(Event e, EventFrequency? f)
    {
        var personal = e.Subjects.ContainsKey("natalPoint");
        var days = Math.Max(0, (e.End - e.Start).TotalDays);
        var every = f?.EveryDays;
        var once = f?.OnceInALife == true;
        var rarity = once ? 100 : every is { } d ? Math.Clamp(Math.Log10(Math.Max(1, d)) * 18, 0, 80) : 0;
        var score = rarity + (personal ? 30 : 0) + Math.Min(20, Math.Log2(1 + days) * 3) + (e.Peaks.Count > 0 ? 5 : 0)
            + e.Weight * 10;

        int tier;
        if (once || e.Kind == "cluster" || (every >= 3650 && personal)) tier = Epoch;
        else if (every >= 3650 || (days >= 14 && every >= 365) || (personal && days >= 30)) tier = Season;
        else if (days >= 0.5 || every >= 7) tier = Days;
        else tier = Detail;
        // A reading never outranks the fact it reads: a school's opinion is not rarer than the sky.
        if (e.Family == EventFamilies.Reading && tier < Season) tier = Season;
        return (tier, Math.Round(score, 1));
    }
}

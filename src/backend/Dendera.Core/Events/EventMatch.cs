using System.Globalization;

namespace Dendera.Core.Events;

/// <summary>What identifies an event across computations: another window or step moves its edges by hours, not its identity.</summary>
public interface IMatchable
{
    string RuleKey { get; }
    string SubjectKey { get; }
    DateTimeOffset Start { get; }
    DateTimeOffset End { get; }
}

/// <summary>Recognizes the same event computed twice (another window, another step, a moved forecast).</summary>
public static class EventMatch
{
    /// <summary>Same rule and subject, spans overlapping or closer than <paramref name="gap"/>.</summary>
    public static bool Same(IMatchable a, IMatchable b, TimeSpan gap) =>
        a.RuleKey == b.RuleKey && a.SubjectKey == b.SubjectKey && Distance(a, b) <= gap;

    private static TimeSpan Distance(IMatchable a, IMatchable b)
    {
        var d = a.Start > b.End ? a.Start - b.End : b.Start > a.End ? b.Start - a.End : TimeSpan.Zero;
        return d;
    }

    private static TimeSpan Overlap(IMatchable a, IMatchable b)
    {
        var from = a.Start > b.Start ? a.Start : b.Start;
        var to = a.End < b.End ? a.End : b.End;
        return to > from ? to - from : TimeSpan.Zero;
    }

    /// <summary>Pairs two lists one to one: the largest overlap first, then the nearest start.</summary>
    public static IReadOnlyList<(TA A, TB B)> Pair<TA, TB>(IReadOnlyList<TA> a, IReadOnlyList<TB> b, TimeSpan gap)
        where TA : IMatchable where TB : IMatchable
    {
        var byKey = b.Select((e, j) => (e, j)).ToLookup(x => (x.e.RuleKey, x.e.SubjectKey));
        var candidates = a.SelectMany((x, i) => byKey[(x.RuleKey, x.SubjectKey)]
                .Where(y => Same(x, y.e, gap))
                .Select(y => (i, y.j, overlap: Overlap(x, y.e), near: (x.Start - y.e.Start).Duration())))
            .OrderByDescending(c => c.overlap).ThenBy(c => c.near).ThenBy(c => c.i).ThenBy(c => c.j);
        var usedA = new HashSet<int>();
        var usedB = new HashSet<int>();
        var pairs = new List<(TA, TB)>();
        foreach (var c in candidates)
        {
            if (usedA.Contains(c.i) || usedB.Contains(c.j)) continue;
            usedA.Add(c.i);
            usedB.Add(c.j);
            pairs.Add((a[c.i], b[c.j]));
        }
        return pairs;
    }

    /// <summary>A short key for links: the rule and subject hashed, and the day of the first peak (else of the start).</summary>
    public static string Key(Event e) => Key(e.RuleKey, e.SubjectKey, e.Peaks.Count > 0 ? e.Peaks[0] : e.Start);

    public static string Key(string ruleKey, string subjectKey, DateTimeOffset anchor) =>
        Fnv($"{ruleKey}|{subjectKey}") + "-" + anchor.UtcDateTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture);

    /// <summary>FNV-1a, 64 bits, hexadecimal.</summary>
    public static string Fnv(string s)
    {
        var h = 14695981039346656037UL;
        foreach (var b in System.Text.Encoding.UTF8.GetBytes(s)) h = (h ^ b) * 1099511628211UL;
        return h.ToString("x16");
    }
}

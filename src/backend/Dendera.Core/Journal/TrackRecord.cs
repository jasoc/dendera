namespace Dendera.Core.Journal;

/// <summary>One journal day: metrics 1..5 (absent when not recorded).</summary>
public sealed record JournalEntry(DateOnly Date, IReadOnlyDictionary<string, int> Metrics);

public static class JournalMetrics
{
    public static readonly IReadOnlyList<string> All = ["energy", "mood", "sleep", "focus", "stress", "gut", "head", "body"];

    /// <summary>Metrics where a higher value is worse (stress); for the others higher is better.</summary>
    public static readonly IReadOnlySet<string> HigherIsWorse = new HashSet<string> { "stress" };
}

/// <summary>A stored prediction: a reading of a rule over a window, as it was registered.</summary>
public sealed record PredictedReading(string RuleKey, string School, DateOnly From, DateOnly To, DateTimeOffset CreatedAt, string Valence);

/// <summary>How one rule did on one metric: the journal on days inside its readings against the other days.</summary>
public sealed record RuleFinding(
    string RuleKey, string School, string Metric, int DaysIn, int DaysOut, double MeanIn, double MeanOut,
    double Difference, double P, double Q, string Evidence)
{
    /// <summary>True when the metric is better on the reading's days (accounting for metrics where higher is worse).</summary>
    public bool Better => JournalMetrics.HigherIsWorse.Contains(Metric) ? Difference < 0 : Difference > 0;
}

public sealed record TrackRecordOptions(int MinDays = 10, int MinDaysIn = 3, int Permutations = 1000, int Seed = 2026);

/// <summary>
/// The test of every school: for each rule, the journal metrics on days covered by its readings (only readings
/// registered before the day: predictions, not explanations) against the other journal days. Permutation test on the
/// difference of means, Benjamini–Hochberg across all (rule, metric) pairs. Evidence: strong (q &lt; 0.05,
/// |diff| ≥ 0.5), hint (q &lt; 0.2, |diff| ≥ 0.3), none.
/// </summary>
public static class TrackRecord
{
    public static IReadOnlyList<RuleFinding> Analyze(
        IReadOnlyList<JournalEntry> journal, IReadOnlyList<PredictedReading> readings, TrackRecordOptions? options = null)
    {
        var o = options ?? new TrackRecordOptions();
        if (journal.Count < o.MinDays) return [];
        var raw = new List<(string Rule, string School, string Metric, int NIn, int NOut, double MIn, double MOut, double Diff, double P)>();
        var rng = new Random(o.Seed);

        foreach (var group in readings.GroupBy(r => r.RuleKey))
        {
            bool Inside(DateOnly day) => group.Any(r =>
                day >= r.From && day <= r.To && r.CreatedAt < new DateTimeOffset(day.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero));
            foreach (var metric in JournalMetrics.All)
            {
                var values = journal.Where(j => j.Metrics.ContainsKey(metric))
                    .Select(j => (In: Inside(j.Date), V: (double)j.Metrics[metric])).ToList();
                var nIn = values.Count(v => v.In);
                var nOut = values.Count - nIn;
                if (values.Count < o.MinDays || nIn < o.MinDaysIn || nOut < o.MinDaysIn) continue;
                var diff = MeanDiff(values);
                var extreme = 0;
                var labels = values.Select(v => v.In).ToArray();
                var vs = values.Select(v => v.V).ToArray();
                for (var k = 0; k < o.Permutations; k++)
                {
                    Shuffle(labels, rng);
                    if (Math.Abs(MeanDiff(vs, labels)) >= Math.Abs(diff) - 1e-12) extreme++;
                }
                var p = (extreme + 1.0) / (o.Permutations + 1.0);
                raw.Add((group.Key, group.First().School, metric, nIn, nOut,
                    values.Where(v => v.In).Average(v => v.V), values.Where(v => !v.In).Average(v => v.V), diff, p));
            }
        }

        var q = BenjaminiHochberg(raw.Select(r => r.P).ToList());
        return raw.Select((r, i) => new RuleFinding(r.Rule, r.School, r.Metric, r.NIn, r.NOut, r.MIn, r.MOut, r.Diff, r.P, q[i],
                q[i] < 0.05 && Math.Abs(r.Diff) >= 0.5 ? "strong" : q[i] < 0.2 && Math.Abs(r.Diff) >= 0.3 ? "hint" : "none"))
            .OrderBy(f => f.Q).ThenByDescending(f => Math.Abs(f.Difference))
            .ToList();
    }

    private static double MeanDiff(List<(bool In, double V)> values) =>
        values.Where(v => v.In).Average(v => v.V) - values.Where(v => !v.In).Average(v => v.V);

    private static double MeanDiff(double[] v, bool[] labels)
    {
        double sIn = 0, sOut = 0;
        int nIn = 0, nOut = 0;
        for (var i = 0; i < v.Length; i++)
        {
            if (labels[i]) { sIn += v[i]; nIn++; }
            else { sOut += v[i]; nOut++; }
        }
        return nIn == 0 || nOut == 0 ? 0 : sIn / nIn - sOut / nOut;
    }

    private static void Shuffle(bool[] a, Random rng)
    {
        for (var i = a.Length - 1; i > 0; i--)
        {
            var j = rng.Next(i + 1);
            (a[i], a[j]) = (a[j], a[i]);
        }
    }

    public static double[] BenjaminiHochberg(IReadOnlyList<double> p)
    {
        var n = p.Count;
        var q = new double[n];
        if (n == 0) return q;
        var order = Enumerable.Range(0, n).OrderBy(i => p[i]).ToArray();
        var min = 1.0;
        for (var r = n - 1; r >= 0; r--)
        {
            var i = order[r];
            min = Math.Min(min, p[i] * n / (r + 1));
            q[i] = Math.Min(1, min);
        }
        return q;
    }
}

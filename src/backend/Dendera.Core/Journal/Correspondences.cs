namespace Dendera.Core.Journal;

/// <summary>A journal day: its values by code (what was said, and what was silent and so absent), and whether something the person did explains it.</summary>
public sealed record JournalEntry(DateOnly Date, IReadOnlyDictionary<string, double> Values, bool Confounded);

/// <param name="Registered">When a prediction was made (null for a fact): only later days can test it.</param>
public sealed record ExposureSpan(DateOnly From, DateOnly To, DateTimeOffset? Registered = null, string? EventKey = null);

/// <summary>Something that comes and goes: a school's rule (with the codes on its nodes) or a fact.</summary>
/// <param name="Family">"prediction" or "exploration".</param>
/// <param name="Codes">The codes to test it on.</param>
public sealed record Exposure(string Key, string Family, string RuleKey, string? Subject, string? School, string? Valence,
    IReadOnlyList<string> Codes, IReadOnlyList<ExposureSpan> Spans);

public sealed record Correspondence(
    string Id, string Family, string Key, string RuleKey, string? Subject, string? School, string Code, int Lag, double Effect, double MeanIn, double MeanOut,
    int DaysIn, int DaysHit, int DaysOut, int Episodes, int EpisodesHit, double P, double Q, string? Level);

/// <summary>An interval of days inside an exposure (lag included), as the journal saw it.</summary>
public sealed record Episode(DateOnly From, DateOnly To, double Mean, bool Hit);

public sealed record SchoolScore(string School, int Hits, int Tests, double Lower);

/// <summary>
/// The judge of every school and of every fact: do some days of the journal go with what the sky, the air or a
/// tradition did? Days inside an exposure against the others, with a delay of 0–2 days; the probability comes from
/// sliding the in/out calendar around (never shuffling days: both the journal and the sky have runs), taking the best
/// delay each time. Predictions and explorations are two families, each with its own Benjamini–Hochberg correction.
/// </summary>
public static class Correspondences
{
    public const string Hint = "hint", Match = "match", Solid = "solid";
    public const int MaxLag = 2, MinDays = 10, MinIn = 3, MinOut = 3, MinEpisodes = 2, MaxShifts = 400, EdgeDays = 7;

    public static IReadOnlyList<Correspondence> Analyze(IReadOnlyList<JournalEntry> journal, IEnumerable<Exposure> exposures)
    {
        if (journal.Count < MinDays) return [];
        var grid = new Grid(journal);
        var raw = new List<Correspondence>();
        foreach (var x in exposures)
        {
            var mask = grid.Mask(x);
            foreach (var code in x.Codes)
            {
                if (grid.Series(code, mask.Excluded) is not { } series) continue;
                if (Test(x, code, mask, series, grid) is { } c) raw.Add(c);
            }
        }
        var result = new List<Correspondence>();
        foreach (var family in raw.GroupBy(c => c.Family))
        {
            var list = family.ToList();
            var q = BenjaminiHochberg(list.Select(c => c.P).ToList());
            result.AddRange(list.Select((c, i) => c with { Q = q[i] }).Select(c => c with { Level = LevelOf(c, grid) }));
        }
        return result.OrderBy(c => c.Level is null).ThenByDescending(c => Rank(c.Level)).ThenBy(c => c.Q)
            .ThenByDescending(c => Math.Abs(c.Effect) * Math.Sqrt(Math.Min(c.DaysIn, c.DaysOut))).ToList();

        // The last 40 % of the days must say the same on their own.
        string? LevelOf(Correspondence c, Grid g)
        {
            var strong = Math.Abs(c.Effect);
            if (c is { Episodes: >= 5, Q: < 0.05 } && g.Late(c) is { } late && Math.Sign(late) == Math.Sign(c.Effect) && Math.Abs(late) >= 0.2) return Solid;
            if (c is { Episodes: >= 3, Q: < 0.2 }) return Match;
            return c.Episodes >= 2 && strong >= 0.4 && c.EpisodesHit >= 0.75 * c.Episodes ? Hint : null;
        }
    }

    private static int Rank(string? level) => level switch { Solid => 3, Match => 2, Hint => 1, _ => 0 };

    private static Correspondence? Test(Exposure x, string code, Mask mask, Series s, Grid grid)
    {
        var n = grid.Length;
        // The effect at every shift of the calendar; the true ones are the lags.
        var effects = new double[n];
        for (var k = 0; k <= MaxLag; k++) effects[k] = Effect(mask, s, k, out _, out _, out _, out _);
        var best = -1;
        for (var k = 0; k <= MaxLag; k++) if (!double.IsNaN(effects[k]) && (best < 0 || Math.Abs(effects[k]) > Math.Abs(effects[best]))) best = k;
        if (best < 0) return null;
        var effect = Effect(mask, s, best, out var dIn, out var dOut, out var mIn, out var mOut);
        var episodes = EpisodesOf(mask, s, best, grid, effect, mOut);
        if (s.Days < MinDays || dIn < MinIn || dOut < MinOut || episodes.Count < MinEpisodes) return null;

        double p = 1;
        if (Math.Abs(effect) >= 0.2 && n > 2 * EdgeDays + MaxLag + 1)
        {
            for (var k = MaxLag + 1; k < n; k++) effects[k] = Effect(mask, s, k, out _, out _, out _, out _);
            var span = n - 2 * EdgeDays + 1;
            var shifts = Math.Min(MaxShifts, span);
            int extreme = 0, used = 0;
            double sum = 0, squares = 0;
            for (var i = 0; i < shifts; i++)
            {
                var k = EdgeDays + (int)((long)i * span / shifts);
                var max = -1.0;
                for (var l = 0; l <= MaxLag; l++) { var e = effects[(k + l) % n]; if (!double.IsNaN(e)) max = Math.Max(max, Math.Abs(e)); }
                if (max < 0) continue;
                used++;
                sum += max;
                squares += max * max;
                if (max >= Math.Abs(effect) - 1e-12) extreme++;
            }
            p = (extreme + 1.0) / (used + 1.0);
            // No shift does as well: the count stops at 1/(shifts + 1). How much better is read on the tail of the
            // shifts' own distribution (largest values: Gumbel), so thousands of tests can still be told apart.
            if (extreme == 0 && used >= 30)
            {
                var mean = sum / used;
                var sd = Math.Sqrt(Math.Max(1e-12, squares / used - mean * mean));
                var beta = sd * Math.Sqrt(6) / Math.PI;
                var tail = 1 - Math.Exp(-Math.Exp(-(Math.Abs(effect) - mean + 0.5772 * beta) / beta));
                p = Math.Clamp(tail, 1e-9, p);
            }
        }
        var hit = 0;
        for (var i = 0; i < n; i++)
            if (s.Valid[i] && mask.In(i - best) && Side(s.Values[i], mOut, effect)) hit++;
        return new Correspondence(Id(x, code), x.Family, x.Key, x.RuleKey, x.Subject, x.School, code, best, Math.Round(effect, 3), mIn, mOut, dIn, hit, dOut,
            episodes.Count, episodes.Count(e => e.Hit), p, 1, null);
    }

    private static bool Side(double value, double usual, double effect) => effect > 0 ? value > usual : value < usual;

    public static string Id(Exposure x, string code) => Events.EventMatch.Fnv($"{x.Family}|{x.Key}|{code}");

    /// <summary>The episodes of a correspondence, for its page.</summary>
    public static IReadOnlyList<Episode> Episodes(IReadOnlyList<JournalEntry> journal, Exposure x, Correspondence c)
    {
        var grid = new Grid(journal);
        var mask = grid.Mask(x);
        return grid.Series(c.Code, mask.Excluded) is { } s ? EpisodesOf(mask, s, c.Lag, grid, c.Effect, c.MeanOut) : [];
    }

    private static List<Episode> EpisodesOf(Mask mask, Series s, int lag, Grid grid, double effect, double usual)
    {
        var list = new List<Episode>();
        foreach (var (a, b) in mask.Runs)
        {
            double sum = 0;
            var n = 0;
            for (var i = Math.Max(0, a + lag); i <= Math.Min(grid.Length - 1, b + lag); i++) if (s.Valid[i]) { sum += s.Values[i]; n++; }
            if (n > 0) list.Add(new Episode(grid.First.AddDays(a + lag), grid.First.AddDays(b + lag), sum / n, Side(sum / n, usual, effect)));
        }
        return list;
    }

    /// <summary>Difference of means (in − out) over the standard deviation, with the calendar moved by <paramref name="shift"/> days around the circle.</summary>
    private static double Effect(Mask mask, Series s, int shift, out int dIn, out int dOut, out double mIn, out double mOut)
    {
        double sum = 0;
        dIn = 0;
        var n = s.Values.Length;
        foreach (var (a, b) in mask.Runs)
        {
            // A lag is not circular at the end of the journal; a shift is.
            int from = a + shift, to = b + shift;
            if (shift <= MaxLag) to = Math.Min(to, n - 1);
            if (from > to) continue;
            sum += s.Sum[to + 1] - s.Sum[from];
            dIn += s.Count[to + 1] - s.Count[from];
        }
        dOut = s.Days - dIn;
        mIn = dIn > 0 ? sum / dIn : 0;
        mOut = dOut > 0 ? (s.Total - sum) / dOut : 0;
        return dIn < MinIn || dOut < MinOut ? double.NaN : (mIn - mOut) / s.Sd;
    }

    /// <summary>How often each school's readings went the way they said (tension = worse, support = better than usual), with a prudent score.</summary>
    public static IReadOnlyList<SchoolScore> Schools(IReadOnlyList<JournalEntry> journal, IEnumerable<Exposure> predictions, JournalVocabulary vocabulary)
    {
        if (journal.Count < MinDays) return [];
        var grid = new Grid(journal);
        var score = new Dictionary<string, (int Hits, int Tests)>();
        foreach (var x in predictions)
        {
            if (x.School is null || x.Valence is not ("tension" or "support")) continue;
            var mask = grid.Mask(x);
            foreach (var code in x.Codes)
            {
                if (vocabulary.Find(code) is not { Worse: not 0 } p || grid.Series(code, mask.Excluded) is not { } s) continue;
                Effect(mask, s, 0, out var dIn, out var dOut, out _, out var usual);
                if (dIn < MinIn || dOut < MinOut) continue;
                var up = p.Worse > 0 == (x.Valence == "tension") ? 1 : -1;
                var episodes = EpisodesOf(mask, s, 0, grid, up, usual);
                var (h, t) = score.GetValueOrDefault(x.School);
                score[x.School] = (h + episodes.Count(e => e.Hit), t + episodes.Count);
            }
        }
        return score.Where(x => x.Value.Tests > 0).Select(x => new SchoolScore(x.Key, x.Value.Hits, x.Value.Tests, Wilson(x.Value.Hits, x.Value.Tests)))
            .OrderByDescending(x => x.Lower).ToList();
    }

    /// <summary>Lower bound of the 95 % Wilson interval of a proportion.</summary>
    public static double Wilson(int hits, int n)
    {
        if (n == 0) return 0;
        const double z = 1.96;
        var p = (double)hits / n;
        return Math.Round((p + z * z / (2 * n) - z * Math.Sqrt(p * (1 - p) / n + z * z / (4.0 * n * n))) / (1 + z * z / n), 3);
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

    /// <summary>The days of an exposure on the journal's calendar, as runs.</summary>
    private sealed record Mask(bool[] Days, IReadOnlyList<(int From, int To)> Runs, HashSet<int> Excluded)
    {
        public bool In(int i) => i >= 0 && i < Days.Length && Days[i];
    }

    /// <summary>One code's values on the calendar, with running sums over two turns (the shifts are circular).</summary>
    private sealed class Series
    {
        public required double[] Values { get; init; }
        public required bool[] Valid { get; init; }
        public required double[] Sum { get; init; }
        public required int[] Count { get; init; }
        public int Days { get; init; }
        public double Total { get; init; }
        public double Sd { get; init; }
    }

    private sealed class Grid
    {
        private readonly IReadOnlyList<JournalEntry> _journal;
        private readonly Dictionary<string, Series?> _series = new();
        private readonly Dictionary<string, (Mask Mask, Exposure X)> _masks = new();
        public DateOnly First { get; }
        public int Length { get; }

        public Grid(IReadOnlyList<JournalEntry> journal)
        {
            _journal = journal;
            First = journal.Min(j => j.Date);
            Length = journal.Max(j => j.Date).DayNumber - First.DayNumber + 1;
        }

        public Mask Mask(Exposure x)
        {
            var days = new bool[Length];
            var excluded = new HashSet<int>();
            foreach (var s in x.Spans)
            for (var i = Math.Max(0, s.From.DayNumber - First.DayNumber); i <= Math.Min(Length - 1, s.To.DayNumber - First.DayNumber); i++)
            {
                var midnight = new DateTimeOffset(First.AddDays(i).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
                if (s.Registered is { } r && r >= midnight) excluded.Add(i);
                else days[i] = true;
            }
            excluded.RemoveWhere(i => days[i]);
            var runs = new List<(int, int)>();
            for (var i = 0; i < Length; i++)
            {
                if (!days[i]) continue;
                var from = i;
                while (i + 1 < Length && days[i + 1]) i++;
                runs.Add((from, i));
            }
            var mask = new Mask(days, runs, excluded);
            _masks[x.Key + "|" + x.Family] = (mask, x);
            return mask;
        }

        public Series? Series(string code, HashSet<int> excluded)
        {
            if (excluded.Count == 0 && _series.TryGetValue(code, out var known)) return known;
            var s = Build(code, excluded, 0);
            if (excluded.Count == 0) _series[code] = s;
            return s;
        }

        private Series? Build(string code, HashSet<int> excluded, int from)
        {
            var values = new double[Length];
            var valid = new bool[Length];
            foreach (var j in _journal)
            {
                var i = j.Date.DayNumber - First.DayNumber;
                if (i < from || excluded.Contains(i) || !j.Values.TryGetValue(code, out var v)) continue;
                (values[i], valid[i]) = (v, true);
            }
            var list = values.Where((_, i) => valid[i]).ToList();
            if (list.Count < (from > 0 ? MinIn + MinOut : MinDays)) return null;
            var mean = list.Average();
            var sd = Math.Sqrt(list.Sum(v => (v - mean) * (v - mean)) / list.Count);
            if (sd < 1e-9) return null;
            var sum = new double[2 * Length + 1];
            var count = new int[2 * Length + 1];
            for (var i = 0; i < 2 * Length; i++)
            {
                var k = i % Length;
                sum[i + 1] = sum[i] + (valid[k] ? values[k] : 0);
                count[i + 1] = count[i] + (valid[k] ? 1 : 0);
            }
            return new Series { Values = values, Valid = valid, Sum = sum, Count = count, Days = list.Count, Total = list.Sum(), Sd = sd };
        }

        /// <summary>The effect on the last 40 % of the journal alone; null when there is too little.</summary>
        public double? Late(Correspondence c)
        {
            if (!_masks.TryGetValue(c.Key + "|" + c.Family, out var m)) return null;
            var dates = _journal.Select(j => j.Date.DayNumber - First.DayNumber).Order().ToList();
            var from = dates[(int)(dates.Count * 0.6)];
            if (Build(c.Code, m.Mask.Excluded, from) is not { } s) return null;
            var e = Effect(m.Mask, s, c.Lag, out _, out _, out _, out _);
            return double.IsNaN(e) ? null : e;
        }
    }
}

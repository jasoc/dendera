using Dendera.Core.Signals;

namespace Dendera.Core.Events;

/// <summary>
/// An event: an interval where a rule holds, with its peaks. A fact (observatory) or a reading (school).
/// </summary>
/// <param name="Id">Stable for the same rule, subjects and first peak (or start).</param>
/// <param name="SubjectKey">What the event is about, for merging and frequency (rule + tags).</param>
/// <param name="Subjects">The tags of the signal at its strongest moment (body, natalPoint, aspect, sign…).</param>
/// <param name="Kind">The signal kind it was built from ("transit-aspect"…), or "cluster".</param>
/// <param name="OpenStart">The event began before the computed window (its start is unknown).</param>
/// <param name="OpenEnd">The event goes on after the computed window.</param>
/// <param name="Value">Raw value of the signal at its strongest moment (orb, Kp, hPa…).</param>
/// <param name="FactIds">For readings built on facts, and for clusters, the facts they come from.</param>
public sealed record Event(
    string Id,
    string Rule,
    string Owner,
    string Family,
    string Kind,
    string SubjectKey,
    IReadOnlyDictionary<string, string> Subjects,
    DateTimeOffset Start,
    DateTimeOffset End,
    IReadOnlyList<DateTimeOffset> Peaks,
    double MaxIntensity,
    double? Value,
    string? Unit,
    bool OpenStart,
    bool OpenEnd,
    IReadOnlyList<string> SignalKeys,
    IReadOnlyList<string> FactIds,
    string? Valence,
    string? Quality,
    double Weight,
    IReadOnlyList<string> Zones) : IMatchable
{
    public string RuleKey => $"{Owner}/{Rule}";
    public string? School => Family == EventFamilies.Reading ? Owner : null;
    public bool ActiveAt(DateTimeOffset t) => t >= Start && t <= End;
}

/// <summary>
/// The one engine that turns signals into events. Frames are pushed in time order (a timeline window, or a whole
/// life for the frequency scan); the session keeps only compact samples per (rule, subject), so a 90-year scan fits
/// in memory. Pure and deterministic.
/// </summary>
public sealed class EventSession
{
    private readonly IReadOnlyList<EventRule> _rules;
    private readonly IReadOnlyDictionary<string, School> _schools;
    private readonly TimeSpan _step;
    private readonly Dictionary<string, List<EventRule>> _byKind;
    private readonly Dictionary<(string Rule, string Subject), Tracker> _trackers = new();
    private DateTimeOffset? _first;
    private DateTimeOffset _last;

    /// <param name="rules">Observatory rules and the rules of the active schools.</param>
    /// <param name="schools">The active schools (for correspondences).</param>
    /// <param name="step">Spacing of the pushed frames.</param>
    public EventSession(IReadOnlyList<EventRule> rules, IEnumerable<School> schools, TimeSpan step)
    {
        _rules = rules;
        _schools = schools.ToDictionary(s => s.Id);
        _step = step <= TimeSpan.Zero ? TimeSpan.FromHours(1) : step;
        _byKind = rules.Where(r => r.Reads.Kind is not null).GroupBy(r => r.Reads.Kind!)
            .ToDictionary(g => g.Key, g => g.ToList());
    }

    public void Push(DateTimeOffset at, IReadOnlyList<Signal> active)
    {
        _first ??= at;
        _last = at;
        var ticks = at.UtcTicks;
        foreach (var s in active)
        {
            if (!_byKind.TryGetValue(s.Kind, out var rules)) continue;
            foreach (var r in rules)
            {
                if (s.Intensity < r.Reads.MinIntensity || !r.Reads.Tags.Matches(s.Tags)) continue;
                var subject = SubjectOf(r, s);
                if (!_trackers.TryGetValue((r.Key, subject), out var tr))
                    _trackers[(r.Key, subject)] = tr = new Tracker(r, subject);
                tr.Add(ticks, s);
            }
        }
    }

    /// <summary>Closes the session: intervals → events, then clusters of facts, then readings built on facts.</summary>
    public IReadOnlyList<Event> Finish()
    {
        if (_first is null) return [];
        var events = new List<Event>();
        foreach (var tr in _trackers.Values) events.AddRange(Build(tr));

        foreach (var r in _rules.Where(r => r.Reads.Cluster is not null)) events.AddRange(Clusters(r, events));

        var facts = events.Where(e => e.Family == EventFamilies.Fact).ToList();
        foreach (var r in _rules.Where(r => r.Reads.Fact is not null))
        foreach (var f in facts.Where(f => f.Rule == r.Reads.Fact && r.Reads.Tags.Matches(f.Subjects)))
        {
            var (valence, quality, weight, zones) = Land(r, f.Subjects);
            events.Add(f with
            {
                Id = $"{r.Key}|{f.SubjectKey}|{Anchor(f.Peaks, f.Start)}",
                Rule = r.Id,
                Owner = r.Owner,
                Family = r.Family,
                FactIds = [f.Id],
                Valence = valence,
                Quality = quality,
                Weight = weight,
                Zones = zones,
            });
        }
        return events.OrderBy(e => e.Start).ThenBy(e => e.Id, StringComparer.Ordinal).ToList();
    }

    /// <summary>Runs a whole window at once.</summary>
    public static IReadOnlyList<Event> Run(
        IReadOnlyList<EventRule> rules, IEnumerable<School> schools, TimeSpan step,
        IEnumerable<(DateTimeOffset At, IReadOnlyList<Signal> Active)> frames)
    {
        var session = new EventSession(rules, schools, step);
        foreach (var (at, active) in frames) session.Push(at, active);
        return session.Finish();
    }

    private static string SubjectOf(EventRule r, Signal s)
    {
        if (r.Event.Subjects is { Count: > 0 } subjects)
            return string.Join('|', subjects.Select(t => s.Tag(t) ?? ""));
        var zonesFrom = r.Lands?.ZonesFrom ?? [];
        return zonesFrom.Count == 0 ? s.Key : $"{s.Key}|{string.Join('|', zonesFrom.Select(t => s.Tag(t) ?? ""))}";
    }

    /// <summary>
    /// The longest gap between two passes that still belongs to the same event, by the body's retrograde loop
    /// (convention of the instrument: a little more than the longest gap between passes seen for that body).
    /// </summary>
    public static double PassGapDays(string? body) => body switch
    {
        "mercury" => 45,
        "venus" => 70,
        "mars" => 110,
        "jupiter" => 200,
        "saturn" => 220,
        "uranus" or "neptune" or "pluto" => 250,
        _ => 0,
    };

    private TimeSpan MergeGap(EventRule r, IReadOnlyDictionary<string, string> tags)
    {
        var frames = _step * 1.5;
        var days = r.Event.Merge switch
        {
            "passes" => PassGapDays(tags.GetValueOrDefault("transitBody") ?? tags.GetValueOrDefault("body")
                ?? Faster(tags.GetValueOrDefault("bodyA"), tags.GetValueOrDefault("bodyB"))),
            "days" => r.Event.MergeDays,
            _ => 0,
        };
        var gap = TimeSpan.FromDays(days);
        return gap > frames ? gap : frames;
    }

    /// <summary>The passes of an aspect between two moving bodies are the loops of the faster one (the Sun and the Moon never loop).</summary>
    private static string? Faster(string? a, string? b)
    {
        var order = new[] { "moon", "sun", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto" };
        if (a is null || b is null) return a ?? b;
        return Array.IndexOf(order, a) <= Array.IndexOf(order, b) ? a : b;
    }

    private IEnumerable<Event> Build(Tracker tr)
    {
        var r = tr.Rule;
        var gap = MergeGap(r, tr.FirstTags).Ticks;
        var start = 0;
        for (var i = 1; i <= tr.Ticks.Count; i++)
        {
            if (i < tr.Ticks.Count && tr.Ticks[i] - tr.Ticks[i - 1] <= gap) continue;
            yield return Interval(tr, start, i - 1);
            start = i;
        }
    }

    private Event Interval(Tracker tr, int from, int to)
    {
        var r = tr.Rule;
        var peaks = Peaks(tr, from, to, r.Event.PeakMin);
        var best = from;
        for (var i = from; i <= to; i++) if (tr.Values[i] > tr.Values[best]) best = i;
        var bestSignal = tr.BestSignal(from, to) ?? tr.First;
        var startT = new DateTimeOffset(tr.Ticks[from], TimeSpan.Zero);
        var endT = new DateTimeOffset(tr.Ticks[to], TimeSpan.Zero);
        var (valence, quality, weight, zones) = r.Lands is null ? (null, null, 0.0, (IReadOnlyList<string>)[]) : Land(r, bestSignal.Tags);
        return new Event(
            $"{r.Key}|{tr.Subject}|{Anchor(peaks, startT)}",
            r.Id, r.Owner, r.Family, bestSignal.Kind, tr.Subject, bestSignal.Tags,
            startT, endT, peaks, tr.Values[best], bestSignal.Value, bestSignal.Unit,
            tr.Ticks[from] <= _first!.Value.UtcTicks, tr.Ticks[to] >= _last.UtcTicks,
            tr.Keys.ToList(), [], valence, quality, weight, zones);
    }

    /// <summary>The event's id for its present peaks and start (after its span changed).</summary>
    public static string IdOf(Event e) => $"{e.RuleKey}|{e.SubjectKey}|{Anchor(e.Peaks, e.Start)}";

    private static string Anchor(IReadOnlyList<DateTimeOffset> peaks, DateTimeOffset start) =>
        (peaks.Count > 0 ? peaks[0] : start).ToString("yyyyMMddHH");

    /// <summary>
    /// Prominent local maxima at or above <paramref name="peakMin"/>, refined between frames by a parabola. A flat
    /// interval (constant intensity) has no peaks; an interval that varies but never reaches the threshold has one, at
    /// its maximum.
    /// </summary>
    private List<DateTimeOffset> Peaks(Tracker tr, int from, int to, double peakMin)
    {
        if (tr.Rule.Event.Exact) return ExactPeaks(tr, from, to, tr.Rule.Event.ExactOrb);
        var peaks = new List<DateTimeOffset>();
        double max = double.MinValue, min = double.MaxValue;
        for (var i = from; i <= to; i++)
        {
            max = Math.Max(max, tr.Values[i]);
            min = Math.Min(min, tr.Values[i]);
        }
        if (max - min < 0.05) return peaks;

        var candidates = new List<int>();
        for (var i = from; i <= to; i++)
        {
            var y = tr.Values[i];
            var left = i > from ? tr.Values[i - 1] : float.MinValue;
            var right = i < to ? tr.Values[i + 1] : float.MinValue;
            if (y >= left && y > right && y >= peakMin) candidates.Add(i);
        }
        // Keep peaks separated by a real dip (or by a gap between passes).
        var kept = new List<int>();
        foreach (var c in candidates)
        {
            if (kept.Count == 0) { kept.Add(c); continue; }
            var prev = kept[^1];
            var dip = float.MaxValue;
            for (var j = prev; j <= c; j++) dip = Math.Min(dip, tr.Values[j]);
            var separated = tr.Ticks[c] - tr.Ticks[prev] > (_step * 3).Ticks;
            if (Math.Min(tr.Values[prev], tr.Values[c]) - dip >= 0.1 || separated && HasGap(tr, prev, c)) kept.Add(c);
            else if (tr.Values[c] > tr.Values[prev]) kept[^1] = c;
        }
        if (kept.Count == 0)
        {
            var best = from;
            for (var i = from; i <= to; i++) if (tr.Values[i] > tr.Values[best]) best = i;
            kept.Add(best);
        }
        foreach (var i in kept) peaks.Add(Refine(tr, i, from, to));
        return peaks;
    }

    /// <summary>Moments of exactness: local minima of the orb under the threshold, separated by the orb opening again.</summary>
    private List<DateTimeOffset> ExactPeaks(Tracker tr, int from, int to, double orb)
    {
        var kept = new List<int>();
        for (var i = from; i <= to; i++)
        {
            var v = tr.Orbs[i];
            if (float.IsNaN(v) || v > orb) continue;
            var left = i > from ? tr.Orbs[i - 1] : float.MaxValue;
            var right = i < to ? tr.Orbs[i + 1] : float.MaxValue;
            if (!(v <= left && v < right)) continue;
            if (kept.Count > 0)
            {
                var prev = kept[^1];
                var rise = float.MinValue;
                for (var j = prev; j <= i; j++) rise = Math.Max(rise, tr.Orbs[j]);
                if (rise - Math.Max(tr.Orbs[prev], v) < 0.1 && !HasGap(tr, prev, i))
                {
                    if (v < tr.Orbs[prev]) kept[^1] = i;
                    continue;
                }
            }
            kept.Add(i);
        }
        return kept.Select(i => RefineMin(tr, i, from, to)).ToList();
    }

    private DateTimeOffset RefineMin(Tracker tr, int i, int from, int to)
    {
        var t = tr.Ticks[i];
        if (i > from && i < to && tr.Ticks[i + 1] - tr.Ticks[i] == tr.Ticks[i] - tr.Ticks[i - 1])
        {
            // The orb is |distance|: a V, not a parabola. Intersect the two sides' lines.
            double y0 = tr.Orbs[i - 1], y1 = tr.Orbs[i], y2 = tr.Orbs[i + 1];
            var slope = Math.Max(y0 - y1, y2 - y1);
            if (slope > 1e-9)
            {
                var off = Math.Clamp(0.5 * (y0 - y2) / slope, -0.5, 0.5);
                t += (long)(off * (tr.Ticks[i + 1] - tr.Ticks[i]));
            }
        }
        return new DateTimeOffset(t, TimeSpan.Zero);
    }

    private bool HasGap(Tracker tr, int a, int b)
    {
        for (var j = a + 1; j <= b; j++) if (tr.Ticks[j] - tr.Ticks[j - 1] > (_step * 1.5).Ticks) return true;
        return false;
    }

    private DateTimeOffset Refine(Tracker tr, int i, int from, int to)
    {
        var t = tr.Ticks[i];
        if (i > from && i < to && tr.Ticks[i + 1] - tr.Ticks[i] == tr.Ticks[i] - tr.Ticks[i - 1])
        {
            double y0 = tr.Values[i - 1], y1 = tr.Values[i], y2 = tr.Values[i + 1];
            var den = y0 - 2 * y1 + y2;
            if (Math.Abs(den) > 1e-9)
            {
                var off = Math.Clamp(0.5 * (y0 - y2) / den, -0.5, 0.5);
                t += (long)(off * (tr.Ticks[i + 1] - tr.Ticks[i]));
            }
        }
        return new DateTimeOffset(t, TimeSpan.Zero);
    }

    private (string? Valence, string? Quality, double Weight, IReadOnlyList<string> Zones) Land(
        EventRule r, IReadOnlyDictionary<string, string> tags)
    {
        if (r.Lands is not { } l) return (null, null, 0, []);
        var zones = new List<string>(l.Zones);
        if (_schools.TryGetValue(r.Owner, out var school))
            foreach (var tag in l.ZonesFrom)
                if (tags.TryGetValue(tag, out var v) && school.Correspondences.TryGetValue(v, out var z))
                    zones.AddRange(z);
        var (valence, quality, weight) = l.Resolve(tags);
        return (valence, quality, weight, zones.Distinct().ToList());
    }

    /// <summary>Greedy clusters: facts whose peaks fall within the window, with enough distinct subjects.</summary>
    private static IEnumerable<Event> Clusters(EventRule r, List<Event> events)
    {
        var c = r.Reads.Cluster!;
        var points = events
            .Where(e => e.Family == EventFamilies.Fact && e.Rule == c.Fact && c.Tags.Matches(e.Subjects))
            .SelectMany(e => (e.Peaks.Count > 0 ? e.Peaks : [e.Start]).Select(p => (At: p, Event: e)))
            .OrderBy(p => p.At)
            .ToList();
        var window = TimeSpan.FromDays(c.WithinDays);
        var i = 0;
        while (i < points.Count)
        {
            var j = i;
            while (j + 1 < points.Count && points[j + 1].At - points[i].At <= window) j++;
            var group = points.Skip(i).Take(j - i + 1).ToList();
            var distinct = group.Select(p => p.Event.Subjects.GetValueOrDefault(c.Distinct) ?? p.Event.SubjectKey).Distinct().ToList();
            if (distinct.Count >= c.MinCount)
            {
                var subjects = new Dictionary<string, string> { [c.Distinct] = string.Join(',', distinct), ["count"] = distinct.Count.ToString() };
                var peaks = group.Select(p => p.At).ToList();
                var subjectKey = string.Join(',', distinct.OrderBy(x => x, StringComparer.Ordinal));
                yield return new Event(
                    $"{r.Key}|{subjectKey}|{Anchor(peaks, peaks[0])}", r.Id, r.Owner, r.Family, "cluster", subjectKey, subjects,
                    peaks[0], peaks[^1], peaks, 1, distinct.Count, null,
                    group.Any(p => p.Event.OpenStart), group.Any(p => p.Event.OpenEnd),
                    group.SelectMany(p => p.Event.SignalKeys).Distinct().ToList(),
                    group.Select(p => p.Event.Id).Distinct().ToList(), null, null, 0, []);
                i = j + 1;
            }
            else i++;
        }
    }

    /// <summary>Compact samples of one (rule, subject): ticks and intensities, plus the signals worth keeping.</summary>
    private sealed class Tracker(EventRule rule, string subject)
    {
        public EventRule Rule { get; } = rule;
        public string Subject { get; } = subject;
        public List<long> Ticks { get; } = [];
        public List<float> Values { get; } = [];
        /// <summary>The signal's value per frame (the orb for aspects), NaN when absent.</summary>
        public List<float> Orbs { get; } = [];
        public HashSet<string> Keys { get; } = [];
        public Signal First { get; private set; } = null!;
        public IReadOnlyDictionary<string, string> FirstTags => First.Tags;
        private readonly List<(int Index, Signal Signal)> _bests = [];
        private long _step;

        public void Add(long ticks, Signal s)
        {
            if (Ticks.Count > 0 && Ticks[^1] == ticks)
            {
                // Several signals of the same subject in one frame: keep the strongest.
                if (s.Intensity > Values[^1])
                {
                    Values[^1] = (float)s.Intensity;
                    Orbs[^1] = (float)(s.Value ?? double.NaN);
                    Remember(Ticks.Count - 1, s);
                }
                Keys.Add(s.Key);
                return;
            }
            First ??= s;
            if (Ticks.Count > 0 && (_step == 0 || ticks - Ticks[^1] < _step)) _step = ticks - Ticks[^1];
            Ticks.Add(ticks);
            Values.Add((float)s.Intensity);
            Orbs.Add((float)(s.Value ?? double.NaN));
            Keys.Add(s.Key);
            Remember(Ticks.Count - 1, s);
        }

        /// <summary>Keeps, per stretch, only the signal at the running maximum (a few per interval).</summary>
        private void Remember(int index, Signal s)
        {
            // A stretch is contiguous in time, not just in index: two passes of the same subject are consecutive in the
            // list but far apart in time, and each must keep its own signal (its sign, its tags).
            var contiguous = _bests.Count > 0 && index - _bests[^1].Index <= 1
                && (index == 0 || _step == 0 || Ticks[index] - Ticks[_bests[^1].Index] <= _step * 3);
            if (!contiguous || s.Intensity >= _bests[^1].Signal.Intensity)
            {
                if (contiguous && s.Intensity >= _bests[^1].Signal.Intensity)
                    _bests[^1] = (index, s);
                else _bests.Add((index, s));
            }
        }

        public Signal? BestSignal(int from, int to)
        {
            Signal? best = null;
            foreach (var (index, signal) in _bests)
                if (index >= from && index <= to && (best is null || signal.Intensity > best.Intensity)) best = signal;
            return best;
        }
    }
}

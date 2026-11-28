using Dendera.Core.Astro;
using Dendera.Core.Events;
using Dendera.Core.Journal;
using Dendera.Core.Signals;

namespace Dendera.Core.Tests;

public class EventEngineTests
{
    private static readonly DateTimeOffset T0 = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static Signal S(string key, string kind, double intensity, params (string, string)[] tags) =>
        new(key, kind, "test", T0, intensity, null, null, tags.ToDictionary(t => t.Item1, t => t.Item2), key, "");

    private static IEnumerable<(DateTimeOffset, IReadOnlyList<Signal>)> Frames(int days, Func<int, IReadOnlyList<Signal>> at) =>
        Enumerable.Range(0, days).Select(d => (T0.AddDays(d), at(d)));

    [Fact]
    public void Passes_of_a_transit_merge_into_one_event_with_several_peaks()
    {
        var rules = RuleJson.ParseObservatory("""
            { "rules": [ { "id": "transit", "reads": { "kind": "transit-aspect" }, "event": { "merge": "passes", "peakMin": 0.9 }, "source": "t" } ] }
            """);
        // Three passes of Mercury (gaps of 10 and 15 days, within Mercury's 45-day loop), then a year later another one.
        double I(int d) => d switch
        {
            >= 10 and <= 16 => 1 - Math.Abs(d - 13) / 4.0,
            >= 27 and <= 33 => 1 - Math.Abs(d - 30) / 4.0,
            >= 49 and <= 55 => 1 - Math.Abs(d - 52) / 4.0,
            >= 400 and <= 404 => 1 - Math.Abs(d - 402) / 3.0,
            _ => 0,
        };
        var events = EventSession.Run(rules, [], TimeSpan.FromDays(1), Frames(420, d => I(d) > 0
            ? [S("transit:mercury:opposition:sun", "transit-aspect", I(d), ("transitBody", "mercury")) with { Value = (1 - I(d)) * 4 }]
            : []));

        Assert.Equal(2, events.Count);
        Assert.Equal([13, 30, 52], events[0].Peaks.Select(p => (int)Math.Round((p - T0).TotalDays)).ToArray());
        Assert.Equal(T0.AddDays(10), events[0].Start);
        Assert.Equal(T0.AddDays(16 + 39), events[0].End);
        Assert.Single(events[1].Peaks);
        Assert.Equal(EventFamilies.Fact, events[0].Family);
    }

    [Fact]
    public void Readings_land_through_correspondences_and_readings_on_facts_copy_the_fact()
    {
        var observatory = RuleJson.ParseObservatory("""
            { "rules": [ { "id": "full-moon", "reads": { "kind": "lunar-phase", "tags": { "phase": ["full"] } },
                           "event": { "subjects": ["phase"] }, "source": "t" } ] }
            """);
        var school = RuleJson.ParseSchool("""
            { "id": "s", "lineage": "western-astrology", "requires": ["ephemeris"],
              "correspondences": { "saturn": ["skeleton", "knees"] },
              "rules": [
                { "id": "retro", "reads": { "kind": "retrograde" }, "lands": { "zonesFrom": ["body"], "valence": "tension", "weight": 0.8 } },
                { "id": "moon", "reads": { "fact": "full-moon" }, "lands": { "zones": ["sleep"], "valence": "fluid" } } ] }
            """);
        var events = EventSession.Run(observatory.Concat(school.Rules).ToList(), [school], TimeSpan.FromDays(1),
            Frames(10, d => d is >= 2 and <= 4
                ? [S("retrograde:saturn", "retrograde", 1, ("body", "saturn")), S("lunar-phase", "lunar-phase", 0.95, ("phase", "full"))]
                : [S("retrograde:saturn", "retrograde", 1, ("body", "saturn"))]));

        var retro = events.Single(e => e.Rule == "retro");
        Assert.Equal(["skeleton", "knees"], retro.Zones);
        Assert.Equal(Valences.Tension, retro.Valence);
        Assert.True(retro.OpenStart && retro.OpenEnd);
        var fact = events.Single(e => e.Rule == "full-moon");
        var reading = events.Single(e => e.Rule == "moon");
        Assert.Equal((fact.Start, fact.End), (reading.Start, reading.End));
        Assert.Equal([fact.Id], reading.FactIds);
        Assert.Equal("s", reading.School);
        Assert.Null(fact.School);
    }

    [Fact]
    public void Track_record_compares_days_inside_predictions_with_the_others()
    {
        var start = new DateOnly(2026, 1, 1);
        var journal = Enumerable.Range(0, 30).Select(i =>
        {
            var day = start.AddDays(i);
            var inside = i % 3 == 0;
            return new JournalEntry(day, new Dictionary<string, int> { ["sleep"] = inside ? 1 : 4, ["mood"] = 3 });
        }).ToList();
        var registered = new DateTimeOffset(2025, 12, 31, 0, 0, 0, TimeSpan.Zero);
        var predictions = Enumerable.Range(0, 10)
            .Select(i => new PredictedReading("s/full-moon", "s", start.AddDays(i * 3), start.AddDays(i * 3), registered, "fluid"))
            .Append(new PredictedReading("s/late", "s", start, start.AddDays(29), new DateTimeOffset(2026, 3, 1, 0, 0, 0, TimeSpan.Zero), "tension"))
            .ToList();

        var findings = TrackRecord.Analyze(journal, predictions);
        var sleep = findings.Single(f => f.RuleKey == "s/full-moon" && f.Metric == "sleep");
        Assert.Equal("strong", sleep.Evidence);
        Assert.False(sleep.Better);
        Assert.Equal(-3, sleep.Difference, 6);
        // Readings registered after the days are explanations, not predictions: they never count.
        Assert.DoesNotContain(findings, f => f.RuleKey == "s/late");
    }
}

/// <summary>The engine on the real sky: the fixtures of docs/plans/dendera-2.md, checked against the ephemeris.</summary>
public class SkyEventTests
{
    private static readonly AstronomyEngineEphemeris Eph = new();
    private static readonly double CataniaLat = 37.49223, CataniaLon = 15.07041;

    /// <summary>Paride: 2001-05-06 06:30 CEST, Catania.</summary>
    private static readonly NatalChart Paride = ChartCalculator.Compute(Eph,
        new BirthData(new DateTimeOffset(2001, 5, 6, 4, 30, 0, TimeSpan.Zero), CataniaLat, CataniaLon));

    private static async Task<IReadOnlyList<Event>> Sky(DateTimeOffset from, DateTimeOffset to, TimeSpan step, NatalChart? natal)
    {
        var provider = new EphemerisProvider(Eph);
        var session = new EventSession(Content.Book.RulesFor(["traditional-astrology"]), [Content.Book.School("traditional-astrology")!], step);
        for (var chunk = from; chunk < to; chunk = chunk.AddDays(120))
        {
            var end = chunk.AddDays(120) < to ? chunk.AddDays(120) - step : to;
            var signals = await provider.GetAsync(new SignalQuery(chunk, end, CataniaLat, CataniaLon, natal, step), default);
            foreach (var g in signals.GroupBy(s => s.At).OrderBy(g => g.Key)) session.Push(g.Key, g.ToList());
        }
        return session.Finish();
    }

    private static void Near(DateTimeOffset expected, DateTimeOffset actual, double days) =>
        Assert.True(Math.Abs((actual - expected).TotalDays) <= days, $"expected ~{expected:yyyy-MM-dd}, got {actual:yyyy-MM-dd HH:mm}");

    private static DateTimeOffset D(int y, int m, int d) => new(y, m, d, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Hierarchy_puts_the_stations_cluster_on_top_and_a_full_moon_among_the_days()
    {
        var events = await Sky(D(2026, 11, 20), D(2027, 1, 10), TimeSpan.FromHours(6), null);
        var cluster = events.Single(e => e.Rule == "stations-cluster");
        Assert.Equal(Hierarchy.Epoch, Hierarchy.Rank(cluster, new EventFrequency(1, 90, null)).Tier);
        var full = events.First(e => e.Rule == "full-moon");
        Assert.Equal(Hierarchy.Days, Hierarchy.Rank(full, new EventFrequency(0, 90, 29.53)).Tier);
    }

    [Fact]
    public async Task Each_retrograde_pass_keeps_its_own_sign()
    {
        // Two passes of the same subject are far apart in time: each keeps the tags of its own stretch.
        var events = await Sky(D(2026, 1, 1), D(2026, 12, 31), TimeSpan.FromHours(6), null);
        var signs = events.Where(e => e.Rule == "retrograde" && e.Owner == EventRule.ObservatoryOwner && e.Subjects["body"] == "mercury" && e.Start.Year == 2026)
            .OrderBy(e => e.Start).Select(e => e.Subjects["sign"]).ToList();
        Assert.Equal(["pisces", "cancer", "scorpio"], signs);
    }

    [Fact]
    public async Task Three_slow_planets_station_in_december_2026_and_make_a_cluster()
    {
        var events = await Sky(D(2026, 11, 20), D(2026, 12, 31), TimeSpan.FromHours(6), null);
        var stations = events.Where(e => e.RuleKey == "observatory/station").ToDictionary(e => e.Subjects["body"]);
        Near(D(2026, 12, 11), stations["saturn"].Peaks.Single(), 1.5);
        Near(D(2026, 12, 13), stations["jupiter"].Peaks.Single(), 1.5);
        Near(D(2026, 12, 13), stations["neptune"].Peaks.Single(), 2);
        var cluster = events.Single(e => e.RuleKey == "observatory/stations-cluster");
        Assert.Equal("3", cluster.Subjects["count"]);
        Assert.Contains(events, e => e.RuleKey == "traditional-astrology/stations-together" && e.FactIds.Contains(cluster.Id));
    }

    [Fact]
    public async Task Mercury_opposes_paride_sun_three_times_as_one_event()
    {
        var events = await Sky(D(2026, 9, 20), D(2026, 12, 20), TimeSpan.FromHours(12), Paride);
        var e = events.Single(x => x.RuleKey == "observatory/transit" && x.SubjectKey == "transit:mercury:opposition:sun");
        Assert.Equal(3, e.Peaks.Count);
        Near(D(2026, 10, 15), e.Peaks[0], 1.5);
        Near(D(2026, 11, 2), e.Peaks[1], 1.5);
        Near(D(2026, 11, 27), e.Peaks[2], 1.5);
    }

    [Fact]
    public async Task Pluto_on_paride_midheaven_and_uranus_on_his_saturn()
    {
        var events = await Sky(D(2026, 1, 1), D(2027, 4, 15), TimeSpan.FromDays(1), Paride);
        var pluto = events.Single(x => x.RuleKey == "observatory/transit" && x.SubjectKey == "transit:pluto:conjunction:mc");
        Assert.Equal(3, pluto.Peaks.Count);
        Near(D(2026, 2, 23), pluto.Peaks[0], 3);
        Near(D(2026, 7, 25), pluto.Peaks[1], 3);
        Near(D(2027, 1, 1), pluto.Peaks[2], 3);

        var uranus = events.Single(x => x.RuleKey == "observatory/transit" && x.SubjectKey == "transit:uranus:conjunction:saturn");
        Assert.Equal(3, uranus.Peaks.Count);
        Near(D(2026, 5, 29), uranus.Peaks[0], 3);
        Near(D(2027, 1, 18), uranus.Peaks[1], 3);
        Near(D(2027, 3, 2), uranus.Peaks[2], 3);
        Near(D(2027, 2, 9), events.Single(x => x.RuleKey == "observatory/station" && x.Subjects["body"] == "uranus" && x.Start.Year == 2027).Peaks.Single(), 3);
    }

    [Fact]
    public async Task The_december_2026_cluster_happens_once_in_paride_life()
    {
        var birth = Paride.Birth.BirthUtc;
        var events = await Sky(birth, birth.AddYears(90), TimeSpan.FromDays(2), Paride);
        var table = FrequencyTable.From(events, 90);
        var clusters = events.Where(e => e.RuleKey == "observatory/stations-cluster").ToList();
        Assert.Single(clusters);
        Near(D(2026, 12, 12), clusters[0].Peaks[0], 3);
        Assert.True(table.Of(clusters[0], null)!.OnceInALife);
    }
}

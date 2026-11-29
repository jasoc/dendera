using Dendera.Core.Events;
using Dendera.Core.Journal;

namespace Dendera.Core.Tests;

public class CorrespondenceTests
{
    private static readonly DateOnly First = new(2025, 6, 1);

    private static Exposure Every(string key, int period, int length, int days, int offset = 0, DateTimeOffset? registered = null) => new(key, "exploration", key, null, null, null, ["headache"],
        Enumerable.Range(0, days / period + 1).Select(i => First.AddDays(offset + i * period)).Where(d => d <= First.AddDays(days))
            .Select(d => new ExposureSpan(d, d.AddDays(length - 1), registered)).ToList());

    private static List<JournalEntry> Days(int n, Func<int, double> headache) =>
        Enumerable.Range(0, n).Select(i => new JournalEntry(First.AddDays(i), new Dictionary<string, double> { ["headache"] = headache(i) }, false)).ToList();

    [Fact]
    public void A_planted_correspondence_is_found_with_its_delay()
    {
        var rng = new Random(1);
        var x = Every("rule", 17, 3, 300);
        // It comes the day after.
        var days = Days(300, i => rng.NextDouble() < (i >= 1 && (i - 1) % 17 < 3 ? .8 : .1) ? 2 : 0);
        var c = Assert.Single(Correspondences.Analyze(days, [x]));
        Assert.Equal(1, c.Lag);
        Assert.Equal(Correspondences.Solid, c.Level);
        Assert.True(c.DaysHit > c.DaysIn / 2);
    }

    [Fact]
    public void Noise_rarely_looks_significant()
    {
        var rng = new Random(7);
        var found = 0;
        var tests = 0;
        for (var run = 0; run < 20; run++)
        {
            // A journal with runs (a bad day follows a bad day) against ten unrelated exposures.
            var v = 0.0;
            var days = Days(240, _ => { v = v * .7 + rng.NextDouble(); return Math.Round(v); });
            var all = Correspondences.Analyze(days, Enumerable.Range(0, 10).Select(k => Every($"r{k}", 9 + k * 4, 2 + k % 4, 240, k)));
            tests += all.Count;
            found += all.Count(c => c.Q < 0.05);
        }
        Assert.True(tests > 150);
        Assert.InRange((double)found / tests, 0, 0.10);
    }

    [Fact]
    public void Two_episodes_are_never_more_than_a_hint_and_one_is_nothing()
    {
        var x = new Exposure("block", "exploration", "block", null, null, null, ["headache"],
            [new(First.AddDays(40), First.AddDays(59)), new(First.AddDays(120), First.AddDays(139))]);
        var days = Days(200, i => i is >= 40 and < 60 or >= 120 and < 140 ? 3 : 0);
        Assert.Equal(Correspondences.Hint, Assert.Single(Correspondences.Analyze(days, [x])).Level);
        Assert.Empty(Correspondences.Analyze(days, [x with { Spans = [x.Spans[0]] }]));
    }

    [Fact]
    public void A_prediction_is_tested_only_on_the_days_after_it_was_registered()
    {
        var late = new DateTimeOffset(First.AddDays(250).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var days = Days(240, i => i % 17 < 3 ? 2 : 0);
        Assert.Empty(Correspondences.Analyze(days, [Every("rule", 17, 3, 240, 0, late)]));
        Assert.Equal(0.0, Correspondences.Wilson(0, 0));
        Assert.InRange(Correspondences.Wilson(9, 10), 0.55, 0.65);
    }
}

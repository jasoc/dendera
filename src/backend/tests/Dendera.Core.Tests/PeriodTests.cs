using Dendera.Core.Astro;
using Dendera.Core.Events;

namespace Dendera.Core.Tests;

public class PeriodTests
{
    [Fact]
    public void Chapters_begin_at_birth_and_at_saturns_quarters_at_least_five_years_apart()
    {
        var birth = new DateTimeOffset(1990, 5, 4, 8, 20, 0, TimeSpan.Zero);
        var list = Periods.Chapters(new AstronomyEngineEphemeris(), birth);
        Assert.Equal(new DateOnly(1990, 5, 4), list[0]);
        Assert.InRange(list.Count, 11, 14);
        Assert.All(list.Zip(list.Skip(1)), x => Assert.InRange((x.Second.DayNumber - x.First.DayNumber) / 365.25, 5, 10));
        Assert.Contains(list, d => d.Year is 2019 or 2020); // the Saturn return
    }

    [Fact]
    public void Subjects_name_their_period_and_the_ones_beside_it()
    {
        var (today, birth) = (new DateOnly(2026, 11, 29), new DateOnly(1990, 5, 4));
        Assert.Equal("2026-11-23", Periods.Parse("week", "now", today, birth, [birth])!.Subject);
        var month = Periods.Parse("month", "2026-12", today, birth, [birth])!;
        Assert.Equal(("2026-11", "2027-01", new DateOnly(2027, 1, 1)), (month.Previous, month.Next, month.To));
        Assert.Equal("2026", Periods.Parse("year", "2026-03-01", today, birth, [birth])!.Subject);
        Assert.Equal("io", Periods.Parse("self", "io", today, birth, [birth])!.Subject);
        Assert.Null(Periods.Parse("day", "ieri", today, birth, [birth]));
    }
}

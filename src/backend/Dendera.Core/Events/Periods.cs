using System.Globalization;
using Dendera.Core.Astro;

namespace Dendera.Core.Events;

/// <param name="Subject">How links and stored texts name it: 2026-11-29, the Monday of a week, 2026-11, 2026, a chapter's first day, "io".</param>
/// <param name="To">The first day after it.</param>
public sealed record Period(string Kind, string Subject, DateOnly From, DateOnly To, string? Previous, string? Next);

/// <summary>The levels a life is told at: day, week, month, year, chapter, self.</summary>
public static class Periods
{
    public static readonly IReadOnlyList<string> Kinds = ["day", "week", "month", "year", "chapter", "self"];
    public const int LifeYears = 90;
    private const double ChapterGapYears = 5;

    public static DateOnly MondayOf(DateOnly d) => d.AddDays(-(((int)d.DayOfWeek + 6) % 7));

    public static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static bool Date(string s, string format, out DateOnly d) => DateOnly.TryParseExact(s, format, CultureInfo.InvariantCulture, DateTimeStyles.None, out d);

    /// <summary>The period of a kind that contains a date.</summary>
    public static Period? Containing(string kind, DateOnly date, DateOnly birth, IReadOnlyList<DateOnly> chapters) => kind switch
    {
        "day" => Day(date),
        "week" => Week(MondayOf(date)),
        "month" => Month(new DateOnly(date.Year, date.Month, 1)),
        "year" => Year(date.Year),
        "chapter" => Chapter(date, birth, chapters),
        "self" => new Period("self", "io", birth, birth.AddYears(LifeYears), null, null),
        _ => null,
    };

    /// <summary>The period a subject names ("now" is the one of today; any date of a week or of a chapter will do).</summary>
    public static Period? Parse(string kind, string subject, DateOnly today, DateOnly birth, IReadOnlyList<DateOnly> chapters)
    {
        if (subject == "now" || kind == "self") return Containing(kind, today, birth, chapters);
        DateOnly d;
        var ok = kind switch
        {
            "month" => Date(subject, "yyyy-MM", out d) || Date(subject, "yyyy-MM-dd", out d),
            "year" => Date(subject, "yyyy", out d) || Date(subject, "yyyy-MM-dd", out d),
            _ => Date(subject, "yyyy-MM-dd", out d),
        };
        return ok && d.Year is > 1 and < 9990 ? Containing(kind, d, birth, chapters) : null;
    }

    private static Period Day(DateOnly d) => new("day", Iso(d), d, d.AddDays(1), Iso(d.AddDays(-1)), Iso(d.AddDays(1)));
    private static Period Week(DateOnly m) => new("week", Iso(m), m, m.AddDays(7), Iso(m.AddDays(-7)), Iso(m.AddDays(7)));
    private static Period Month(DateOnly m) => new("month", m.ToString("yyyy-MM", CultureInfo.InvariantCulture), m, m.AddMonths(1),
        m.AddMonths(-1).ToString("yyyy-MM", CultureInfo.InvariantCulture), m.AddMonths(1).ToString("yyyy-MM", CultureInfo.InvariantCulture));
    private static Period Year(int y) => new("year", y.ToString("0000"), new DateOnly(y, 1, 1), new DateOnly(y + 1, 1, 1), (y - 1).ToString("0000"), (y + 1).ToString("0000"));

    private static Period? Chapter(DateOnly date, DateOnly birth, IReadOnlyList<DateOnly> chapters)
    {
        var i = chapters.Count - 1;
        while (i >= 0 && chapters[i] > date) i--;
        if (i < 0) return null;
        return new Period("chapter", Iso(chapters[i]), chapters[i], i + 1 < chapters.Count ? chapters[i + 1] : birth.AddYears(LifeYears),
            i > 0 ? Iso(chapters[i - 1]) : null, i + 1 < chapters.Count ? Iso(chapters[i + 1]) : null);
    }

    /// <summary>
    /// Where the chapters of a life begin: birth, then every first time Saturn reaches a conjunction, square or opposition
    /// to its natal place (retrograde passes of the same one are the same beginning: they are less than five years apart).
    /// </summary>
    public static IReadOnlyList<DateOnly> Chapters(IEphemeris eph, DateTimeOffset birth)
    {
        var natal = eph.Position(Bodies.Saturn, birth).Longitude;
        // Distance to the nearest quarter, −45…+45, growing while Saturn moves forward.
        double Off(DateTimeOffset t) => ((eph.Position(Bodies.Saturn, t).Longitude - natal) % 90 + 90 + 45) % 90 - 45;
        var list = new List<DateOnly> { DateOnly.FromDateTime(birth.UtcDateTime) };
        var last = birth;
        var before = Off(birth);
        var step = TimeSpan.FromDays(10);
        for (var t = birth + step; t <= birth.AddYears(LifeYears); t += step)
        {
            var now = Off(t);
            if (before < 0 && now >= 0 && now - before < 20 && (t - last).TotalDays > ChapterGapYears * 365.25)
            {
                var (a, b) = (t - step, t);
                while (b - a > TimeSpan.FromHours(6)) { var m = a + (b - a) / 2; if (Off(m) < 0) a = m; else b = m; }
                list.Add(DateOnly.FromDateTime(b.UtcDateTime));
                last = b;
            }
            before = now;
        }
        return list;
    }
}

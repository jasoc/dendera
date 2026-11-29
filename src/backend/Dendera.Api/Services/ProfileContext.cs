using Dendera.Api.Data;
using Dendera.Core.Astro;
using Dendera.Core.Events;

namespace Dendera.Api.Services;

/// <summary>Everything derived from a stored profile that the pipeline needs.</summary>
public sealed record ProfileContext(Profile Profile, NatalChart Natal, IReadOnlyList<School> Schools, IReadOnlyList<EventRule> Rules)
{
    public TimeSpan CurrentOffset(DateTimeOffset at) => TimeZones.OffsetAt(Profile.CurrentTimeZone, at);

    /// <summary>The person's data that change a text (birth, place, houses, sex), without the schools.</summary>
    public string Fingerprint => string.Join('|', Profile.BirthUtc.UtcTicks, Profile.BirthLatitude, Profile.BirthLongitude,
        Math.Round(Profile.CurrentLatitude, 2), Math.Round(Profile.CurrentLongitude, 2), Profile.HouseSystem, Profile.Sex);

    /// <summary>The day the person is living at an instant.</summary>
    public DateOnly LocalDate(DateTimeOffset at) => DateOnly.FromDateTime(at.ToOffset(CurrentOffset(at)).DateTime);

    /// <summary>Local midnight of a date, in the person's time zone.</summary>
    public DateTimeOffset Midnight(DateOnly date)
    {
        var local = date.ToDateTime(TimeOnly.MinValue);
        var offset = TimeZones.Find(Profile.CurrentTimeZone)?.GetUtcOffset(local) ?? TimeSpan.Zero;
        return new DateTimeOffset(local, offset);
    }

    /// <summary>Identity of what a frequency scan depends on: the birth, the current place and the rules.</summary>
    public string ScanKey => string.Join('|', Profile.BirthUtc.UtcTicks, Profile.BirthLatitude, Profile.BirthLongitude,
        Math.Round(Profile.CurrentLatitude, 2), Math.Round(Profile.CurrentLongitude, 2), Profile.HouseSystem, Profile.Sex,
        string.Join(',', Schools.Select(s => $"{s.Id}@{s.Version}")));
}

public sealed class ProfileContextFactory(IEphemeris ephemeris, ContentStore content)
{
    /// <param name="schools">Override of the profile's active schools (not saved); null → the profile's own.</param>
    public ProfileContext Create(Profile profile, IEnumerable<string>? schools = null)
    {
        var system = Enum.TryParse<HouseSystem>(profile.HouseSystem, true, out var hs) ? hs : HouseSystem.Placidus;
        var natal = ChartCalculator.Compute(ephemeris,
            new BirthData(profile.BirthUtc, profile.BirthLatitude, profile.BirthLongitude, profile.Sex), system);
        var ids = content.Book.Normalize(schools ?? profile.SchoolIds);
        var active = ids.Select(id => content.Book.School(id)!).ToList();
        return new ProfileContext(profile, natal, active, content.Book.RulesFor(ids));
    }

    /// <summary>Parses "?schools=a,b" (null or blank → no override).</summary>
    public static IReadOnlyList<string>? ParseOverride(string? schools) =>
        string.IsNullOrWhiteSpace(schools)
            ? null
            : schools.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
}

public static class TimeZones
{
    public static TimeZoneInfo? Find(string? ianaId)
    {
        if (string.IsNullOrWhiteSpace(ianaId)) return null;
        try { return TimeZoneInfo.FindSystemTimeZoneById(ianaId); }
        catch (Exception ex) when (ex is TimeZoneNotFoundException or InvalidTimeZoneException) { return null; }
    }

    public static TimeSpan OffsetAt(string? ianaId, DateTimeOffset at) =>
        Find(ianaId)?.GetUtcOffset(at) ?? TimeSpan.Zero;

    /// <summary>Offset in effect for a local wall-clock time (best effort; historical DST may be imprecise).</summary>
    public static int? OffsetMinutesForLocal(string? ianaId, DateTime local)
    {
        var tz = Find(ianaId);
        return tz is null ? null : (int)tz.GetUtcOffset(DateTime.SpecifyKind(local, DateTimeKind.Unspecified)).TotalMinutes;
    }
}

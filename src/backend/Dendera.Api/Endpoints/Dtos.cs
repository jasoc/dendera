using Dendera.Api.Data;
using Dendera.Core.Events;
using Dendera.Core.Journal;

namespace Dendera.Api.Endpoints;

public sealed record ProfileDto(
    int Id, string Name, DateTime BirthLocal, int BirthUtcOffsetMinutes, DateTimeOffset BirthUtc, bool BirthTimeKnown,
    string BirthPlace, double BirthLatitude, double BirthLongitude, string? BirthTimeZone,
    string CurrentPlace, double CurrentLatitude, double CurrentLongitude, string? CurrentTimeZone,
    string HouseSystem, IReadOnlyList<string> Schools, string Language, string? Sex)
{
    public static ProfileDto From(Profile p) => new(
        p.Id, p.Name, p.BirthLocal, p.BirthUtcOffsetMinutes, p.BirthUtc, p.BirthTimeKnown, p.BirthPlace, p.BirthLatitude,
        p.BirthLongitude, p.BirthTimeZone, p.CurrentPlace, p.CurrentLatitude, p.CurrentLongitude, p.CurrentTimeZone,
        p.HouseSystem, p.SchoolIds, p.Language, p.Sex);
}

public sealed record ProfileInput(
    string Name, DateTime BirthLocal, int BirthUtcOffsetMinutes, bool BirthTimeKnown, string BirthPlace,
    double BirthLatitude, double BirthLongitude, string? BirthTimeZone, string? CurrentPlace, double? CurrentLatitude,
    double? CurrentLongitude, string? CurrentTimeZone, string? HouseSystem, IReadOnlyList<string>? Schools, string? Language, string? Sex = null)
{
    /// <summary>Validation errors as i18n keys under <c>validation.*</c>.</summary>
    public IEnumerable<string> Validate()
    {
        if (string.IsNullOrWhiteSpace(Name)) yield return "validation.name";
        if (BirthLatitude is < -90 or > 90 || BirthLongitude is < -180 or > 180) yield return "validation.birthPlace";
        if (CurrentLatitude is < -90 or > 90 || CurrentLongitude is < -180 or > 180) yield return "validation.currentPlace";
        if (BirthUtcOffsetMinutes is < -14 * 60 or > 14 * 60) yield return "validation.offset";
        if (!Sexes.IsValid(Sex)) yield return "validation.sex";
        if (BirthLocal.Year is < 1700 or > 2200) yield return "validation.birthDate";
    }

    public void ApplyTo(Profile p, RuleBook book)
    {
        p.Name = Name.Trim();
        p.BirthLocal = DateTime.SpecifyKind(BirthLocal, DateTimeKind.Unspecified);
        p.BirthUtcOffsetMinutes = BirthUtcOffsetMinutes;
        p.BirthTimeKnown = BirthTimeKnown;
        p.BirthPlace = BirthPlace.Trim();
        p.BirthLatitude = BirthLatitude;
        p.BirthLongitude = BirthLongitude;
        p.BirthTimeZone = BirthTimeZone;
        p.CurrentPlace = string.IsNullOrWhiteSpace(CurrentPlace) ? p.BirthPlace : CurrentPlace.Trim();
        p.CurrentLatitude = CurrentLatitude ?? BirthLatitude;
        p.CurrentLongitude = CurrentLongitude ?? BirthLongitude;
        p.CurrentTimeZone = CurrentTimeZone ?? BirthTimeZone;
        p.HouseSystem = string.IsNullOrWhiteSpace(HouseSystem) ? "Placidus" : HouseSystem;
        p.Schools = string.Join(',', book.Normalize(Schools ?? book.Schools.Select(s => s.Id)));
        p.Sex = Sex;
        p.Language = Dendera.Core.I18n.Locales.Resolve(Language);
    }
}

public sealed record SchoolsInput(IReadOnlyList<string> Schools);

public sealed record JournalDto(
    DateOnly Date, int? Energy, int? Mood, int? Sleep, int? Focus, int? Stress, int? Gut, int? Head, int? Body,
    string? Notes, TimeOnly? IllnessOnset)
{
    public static JournalDto From(JournalDay d) =>
        new(d.Date, d.Energy, d.Mood, d.Sleep, d.Focus, d.Stress, d.Gut, d.Head, d.Body, d.Notes, d.IllnessOnset);

    public IEnumerable<string> Validate()
    {
        foreach (var v in new[] { Energy, Mood, Sleep, Focus, Stress, Gut, Head, Body })
            if (v is < 1 or > 5) { yield return "validation.metric"; yield break; }
        if (Notes?.Length > 4000) yield return "validation.notes";
    }

    public void ApplyTo(JournalDay d)
    {
        (d.Energy, d.Mood, d.Sleep, d.Focus, d.Stress, d.Gut, d.Head, d.Body) = (Energy, Mood, Sleep, Focus, Stress, Gut, Head, Body);
        d.Notes = string.IsNullOrWhiteSpace(Notes) ? null : Notes.Trim();
        d.IllnessOnset = IllnessOnset;
    }

    public JournalEntry ToCore()
    {
        var m = new Dictionary<string, int>();
        void Add(string k, int? v) { if (v is { } x) m[k] = x; }
        Add("energy", Energy); Add("mood", Mood); Add("sleep", Sleep); Add("focus", Focus);
        Add("stress", Stress); Add("gut", Gut); Add("head", Head); Add("body", Body);
        return new JournalEntry(Date, m);
    }
}

public sealed record RuleFindingView(
    string RuleKey, string School, string RuleName, string Metric, string MetricName, int DaysIn, int DaysOut,
    double MeanIn, double MeanOut, double Difference, double P, double Q, string Evidence, bool Better, string Text);

public sealed record TrackRecordView(int JournalDays, int Predictions, string? Message, IReadOnlyList<RuleFindingView> Findings);

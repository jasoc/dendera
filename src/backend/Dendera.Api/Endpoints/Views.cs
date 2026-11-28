using Dendera.Api.Services;
using Dendera.Core.Astro;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Dendera.Core.Readings;
using Dendera.Core.Rules;
using Dendera.Core.Signals;

namespace Dendera.Api.Endpoints;

public sealed record FrequencyView(int Count, double Years, double? EveryDays, string? Label, bool Once);

public sealed record EventView(
    string Id, string Family, string Rule, string RuleKey, string Owner, string? School, string Kind,
    string Title, string Name, string Why, string Detail, string Source,
    IReadOnlyDictionary<string, string> Subjects,
    DateTimeOffset Start, DateTimeOffset End, IReadOnlyList<DateTimeOffset> Peaks, string? PassesLabel,
    double MaxIntensity, double? Value, string? Unit, bool OpenStart, bool OpenEnd,
    string? Valence, string? ValenceLabel, string? Quality, double Weight, IReadOnlyList<string> Zones,
    FrequencyView? Frequency, IReadOnlyList<string> FactIds, IReadOnlyList<string> SignalKeys,
    int Tier, double Score, string? ParentFactId);

public sealed record SignalView(
    string Key, string Kind, string Source, string Label, string Detail, double Intensity, double? Value, string? Unit,
    IReadOnlyDictionary<string, string> Tags);

public sealed record TrackView(
    string Key, string Kind, string Source, string Label, string? Unit, IReadOnlyDictionary<string, string> Tags,
    IReadOnlyList<double[]> Samples);

public sealed record CoverageView(string Influence, string Status, string Label, DateTimeOffset? From, DateTimeOffset? To);

public sealed record SourceView(string Source, bool Ok, int Samples, string? Error);

public sealed record TimelineView(
    DateTimeOffset From, DateTimeOffset To, double StepHours, IReadOnlyList<TrackView> Tracks, IReadOnlyList<EventView> Events,
    IReadOnlyList<CoverageView> Coverage, IReadOnlyList<SourceView> Sources, bool FrequenciesReady,
    IReadOnlyList<NatalPointView> Natal);

public sealed record NatalPointView(string Id, string Name, double Longitude, string Position, int House, bool Retrograde);

public sealed record SkyBodyView(string Id, string Name, double Longitude, double Speed, string Sign, string Position, int? House, bool Retrograde, double Latitude = 0);

public sealed record NodeLightView(string Node, double Light, string Valence, IReadOnlyList<string> Events);

public sealed record HdView(IReadOnlyList<string> DefinedCenters, IReadOnlyList<int> NatalGates);

public sealed record MomentView(
    DateTimeOffset At, IReadOnlyList<SkyBodyView> Sky, IReadOnlyList<NatalPointView> Natal, double[] NatalCusps,
    IReadOnlyList<SignalView> Signals, IReadOnlyList<EventView> Events, IReadOnlyList<NodeLightView> Lights,
    IReadOnlyList<CoverageView> Coverage, HdView HumanDesign, bool FrequenciesReady, AnglesView Angles, IReadOnlyList<HelioPosition>? Helio = null);

/// <summary>The sky's frame now at the person's current place: the angles, and what turns any sky position into
/// azimuth and altitude (local sidereal time in degrees, latitude, obliquity).</summary>
public sealed record AnglesView(double Asc, double Mc, double Lst = 0, double Latitude = 0, double Longitude = 0, double Obliquity = 23.44);

/// <summary>Turns core objects into localized views. One per request (a locale and the frequency table).</summary>
public sealed class ViewBuilder(Localizer l, RuleBook book, FrequencyTable frequencies)
{
    public Localizer L => l;

    /// <summary>Template arguments from tags: ids get their localized name, numbers stay numbers.</summary>
    public Dictionary<string, object?> Args(IReadOnlyDictionary<string, string> tags)
    {
        var args = new Dictionary<string, object?>();
        foreach (var (k, v) in tags)
        {
            if (double.TryParse(v, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d)
                && k is not ("gate" or "line"))
                args[k] = d;
            else
                args[k] = v.Contains(',') ? string.Join(", ", v.Split(',').Select(Name)) : Name(v);
        }
        return args;
    }

    public string Name(string id) => l.TryT($"lexicon.{id}") ?? id;

    public EventView Event(Event e)
    {
        var rule = Rule(e);
        var args = Args(e.Subjects);
        args["value"] = e.Value is { } v ? Math.Round(v, Math.Abs(v) >= 100 ? 0 : 2) : null;
        args["unit"] = e.Unit;
        args["passes"] = e.Peaks.Count;
        args["count"] = e.Subjects.TryGetValue("count", out var c) ? double.Parse(c) : e.Peaks.Count;
        var key = $"rule.{e.Owner}.{e.Rule}";
        var name = l.T($"{key}.name", args);
        // A reading's label is what happens ("Saturno quadratura Venere natale"); the rule's name says what it means.
        var title = l.TryT($"{key}.title", args) ?? l.TryT($"signal.{e.Kind}", args) ?? name;
        var detail = l.TryT($"{key}.detail", args) ?? "";
        var freq = frequencies.Of(e, rule);
        var (tier, score) = Hierarchy.Rank(e, freq);
        return new EventView(
            e.Id, e.Family, e.Rule, e.RuleKey, e.Owner, e.School, e.Kind, title, name, l.T($"{key}.why", args), detail,
            rule?.Source ?? "", e.Subjects, e.Start, e.End, e.Peaks,
            e.Peaks.Count > 1 ? l.T("passes", ("n", e.Peaks.Count)) : null,
            e.MaxIntensity, e.Value, e.Unit, e.OpenStart, e.OpenEnd,
            e.Valence, e.Valence is null ? null : l.T($"valence.{e.Valence}"), e.Quality, e.Weight, e.Zones,
            freq is null ? null : Frequency(freq), e.FactIds, e.SignalKeys, tier, score, e.FactIds.FirstOrDefault());
    }

    public FrequencyView Frequency(EventFrequency f)
    {
        string? label;
        if (f.EveryDays is { } d)
        {
            label = d >= 330 ? l.T("frequency.years", ("n", Math.Max(1, Math.Round(d / 365.25))))
                : d >= 28 ? l.T("frequency.months", ("n", Math.Max(1, Math.Round(d / 30.44))))
                : d >= 7 ? l.T("frequency.weeks", ("n", Math.Max(1, Math.Round(d / 7))))
                : d >= 1 ? l.T("frequency.days", ("n", Math.Round(d)))
                : l.T("frequency.hours", ("n", Math.Max(1, Math.Round(d * 24))));
        }
        else label = f.Count <= 1 ? l.T("frequency.once") : null;
        return new FrequencyView(f.Count, f.Years, f.EveryDays, label, f.OnceInALife);
    }

    private EventRule? Rule(Event e) => e.Owner == EventRule.ObservatoryOwner
        ? book.Observatory.FirstOrDefault(r => r.Id == e.Rule)
        : book.School(e.Owner)?.Rules.FirstOrDefault(r => r.Id == e.Rule);

    public SignalView Signal(Signal s)
    {
        var args = Args(s.Tags);
        var label = l.TryT($"signal.{s.Kind}", args) ?? s.Label;
        return new SignalView(s.Key, s.Kind, s.Source, label, s.Detail, s.Intensity, s.Value, s.Unit, s.Tags);
    }

    public TrackView Track(SignalTrack t)
    {
        var label = l.TryT($"signal.{t.Kind}", Args(t.Tags)) ?? t.Label;
        if (t.Kind == SignalKinds.Placement && t.Tags.TryGetValue("body", out var body)) label = Name(body);
        return new TrackView(t.Key, t.Kind, t.Source, label, t.Unit, t.Tags,
            t.Samples.Select(s => new[] { s.At.ToUnixTimeMilliseconds(), Math.Round(s.Intensity, 3), s.Value ?? double.NaN }).ToList());
    }

    public CoverageView Coverage(CoverageInfo c) =>
        new(c.Influence, c.Status, l.T($"coverage.{c.Status}"), c.From, c.To);

    public IReadOnlyList<NatalPointView> Natal(NatalChart natal) =>
        natal.Points.Select(p => new NatalPointView(p.Id, Name(p.Id), p.Longitude, Zodiac.Format(p.Longitude), p.House, p.Retrograde)).ToList();

    /// <summary>
    /// The events worth a timeline at this zoom: every fact, and the readings that last at least two frames, the
    /// heaviest first up to a cap (the Moon's hourly readings belong to the day view, not to a year).
    /// </summary>
    public static IReadOnlyList<Event> ForZoom(IEnumerable<Event> events, TimeSpan step, int maxReadings = 600)
    {
        var list = events.ToList();
        var facts = list.Where(e => e.Family == EventFamilies.Fact);
        var readings = list.Where(e => e.Family == EventFamilies.Reading && (step <= TimeSpan.FromHours(1) || e.End - e.Start >= step * 2))
            .OrderByDescending(e => e.Weight * Math.Max(1, e.Peaks.Count) * Math.Log(2 + (e.End - e.Start).TotalDays))
            .Take(maxReadings);
        return facts.Concat(readings).OrderBy(e => e.Start).ToList();
    }

    public TimelineView Timeline(TimelineResult r, NatalChart natal) => new(
        r.From, r.To, r.Step.TotalHours,
        r.Tracks.Select(Track).ToList(),
        ForZoom(r.Events, r.Step).Select(Event).ToList(),
        r.Coverage.Select(Coverage).ToList(),
        r.Sources.Select(s => new SourceView(s.Source, s.Ok, s.Samples, s.Error)).ToList(),
        frequencies.Size > 0,
        Natal(natal));

    /// <summary>Light of each body node from the readings active at an instant (1 − e^−Σweight), coloured by the strongest.</summary>
    public static IReadOnlyList<NodeLightView> Lights(IEnumerable<Event> active)
    {
        var byNode = new Dictionary<string, List<Event>>();
        foreach (var e in active.Where(e => e.Family == EventFamilies.Reading))
        foreach (var z in e.Zones)
            (byNode.TryGetValue(z, out var list) ? list : byNode[z] = []).Add(e);
        return byNode.Select(kv =>
            {
                var sum = kv.Value.Sum(e => e.Weight);
                var strongest = kv.Value.MaxBy(e => e.Weight)!;
                return new NodeLightView(kv.Key, Math.Round(1 - Math.Exp(-sum), 3), strongest.Valence ?? Valences.Neutral,
                    kv.Value.Select(e => e.Id).ToList());
            })
            .OrderByDescending(n => n.Light)
            .ToList();
    }
}

// ---------- catalog ----------

public sealed record KindView(string Kind, string Name, string Description, bool Curve);

public sealed record InfluenceView(
    string Id, string Name, string Description, string Icon, string ProviderKind, string ProviderName, string Url,
    string License, string Reliability, IReadOnlyList<KindView> Kinds, DateTimeOffset? CoverageFrom, DateTimeOffset? CoverageTo,
    bool Stored, InfluenceStatus? Status);

public sealed record RuleReadsView(string? Kind, string? Fact, IReadOnlyDictionary<string, IReadOnlyList<string>> Tags, double MinIntensity,
    string? ClusterFact, int? ClusterMinCount, double? ClusterWithinDays);

public sealed record RuleLandsView(IReadOnlyList<string> Zones, IReadOnlyList<string> ZonesFrom, string Valence, string Quality, double Weight);

public sealed record RuleView(
    string Key, string Id, string Owner, string Family, string Name, string Why, string? DetailTemplate, string Source,
    RuleReadsView Reads, RuleLandsView? Lands, double? EveryDays, string Merge);

public sealed record RelationView(string Id, string School, string From, string To, string Kind, string Text);

public sealed record SchoolView(
    string Id, string Version, string Name, string Tradition, string Description, string Icon, string Lineage, string LineageName,
    IReadOnlyList<string> Parents, IReadOnlyList<string> Requires, IReadOnlyList<string> References,
    IReadOnlyDictionary<string, IReadOnlyList<string>> Correspondences, IReadOnlyList<RuleView> Rules, IReadOnlyList<RelationView> Relations);

public sealed record BodyNodeView(string Id, string Layer, string? Seat, string? Parent, string Name, string Description);

public sealed record LayerView(string Id, string Name);

public sealed record LineageView(string Id, string Name, string Description);

public sealed record MetricView(string Id, string Name);

public sealed record CatalogView(
    string Locale, IReadOnlyList<string> Locales, IReadOnlyList<InfluenceView> Influences, IReadOnlyList<RuleView> Observatory,
    IReadOnlyList<SchoolView> Schools, IReadOnlyList<LayerView> Layers, IReadOnlyList<BodyNodeView> Body,
    IReadOnlyList<LineageView> Lineages, IReadOnlyList<MetricView> Metrics);

public static class CatalogBuilder
{
    public static CatalogView Build(Localizer l, RuleBook book, IEnumerable<ISignalProvider> providers, InfluenceStatusBoard board)
    {
        RuleView Rule(EventRule r) => new(
            r.Key, r.Id, r.Owner, r.Family, l.T($"{r.TextKey}.name"), l.T($"{r.TextKey}.why"),
            l.Bundle.TryGet($"{r.TextKey}.detail", out var d) ? d : null, r.Source,
            new RuleReadsView(r.Reads.Kind, r.Reads.Fact, r.Reads.Tags.Values, r.Reads.MinIntensity,
                r.Reads.Cluster?.Fact, r.Reads.Cluster?.MinCount, r.Reads.Cluster?.WithinDays),
            r.Lands is { } x ? new RuleLandsView(x.Zones, x.ZonesFrom, x.Valence, x.Quality, x.Weight) : null,
            r.EveryDays, r.Event.Merge);

        return new CatalogView(
            l.Locale, Locales.Supported,
            providers.Select(p =>
            {
                var i = p.Info;
                return new InfluenceView(i.Id, l.T($"influence.{i.Id}.name"), l.T($"influence.{i.Id}.description"), i.Icon,
                    i.ProviderKind, i.ProviderName, i.Url, i.License, i.Reliability,
                    i.Kinds.Select(k => new KindView(k.Kind, l.TryT($"kind.{k.Kind}") ?? k.Kind, l.TryT($"kindinfo.{k.Kind}") ?? k.Description,
                        TimelineService.CurveKinds.Contains(k.Kind))).ToList(),
                    i.Covers.From, i.Covers.To, i.Covers.Stored, board.Last(i.Id));
            }).ToList(),
            book.Observatory.Select(Rule).ToList(),
            book.Schools.Select(s => new SchoolView(
                s.Id, s.Version, l.T($"school.{s.Id}.name"), l.T($"school.{s.Id}.tradition"), l.T($"school.{s.Id}.description"),
                s.Icon, s.Lineage, l.T($"lineage.{s.Lineage}.name"), s.Parents, s.Requires, s.References, s.Correspondences,
                s.Rules.Select(Rule).ToList(),
                s.Relations.Select(r => new RelationView(r.Id, s.Id, r.From, r.To, r.Kind, l.T($"relation.{s.Id}.{r.Id}"))).ToList())).ToList(),
            BodyLayers.All.Select(id => new LayerView(id, l.TryT($"layer.{id}") ?? id)).ToList(),
            BodyZones.Nodes.Select(n => new BodyNodeView(n.Id, n.Layer, n.Seat, n.Parent,
                l.TryT($"body.{n.Id}.name") ?? n.Id, l.TryT($"body.{n.Id}.description") ?? "")).ToList(),
            Lineages.All.Select(x => new LineageView(x.Id, l.T($"lineage.{x.Id}.name"), l.T($"lineage.{x.Id}.description"))).ToList(),
            Dendera.Core.Journal.JournalMetrics.All.Select(m => new MetricView(m, l.T($"metric.{m}"))).ToList());
    }
}

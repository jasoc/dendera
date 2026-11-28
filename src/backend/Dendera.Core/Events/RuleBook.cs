using System.Text.Json;
using System.Text.Json.Nodes;
using Dendera.Core.I18n;
using Dendera.Core.Rules;
using Dendera.Core.Signals;

namespace Dendera.Core.Events;

/// <summary>The two families of events: facts (observatory, no school) and readings (a school's interpretation).</summary>
public static class EventFamilies
{
    public const string Fact = "fact";
    public const string Reading = "reading";
}

/// <summary>What a reading does to the person, as its school sees it. Not a score: a direction.</summary>
public static class Valences
{
    public const string Tension = "tension";
    public const string Support = "support";
    public const string Fluid = "fluid";
    public const string Mixed = "mixed";
    public const string Neutral = "neutral";

    public static readonly IReadOnlyList<string> All = [Tension, Support, Fluid, Mixed, Neutral];
}

/// <summary>Tag conditions: each listed tag must have one of the values ("*" = any value, but present).</summary>
public sealed record TagFilter(IReadOnlyDictionary<string, IReadOnlyList<string>> Values)
{
    public static readonly TagFilter Any = new(new Dictionary<string, IReadOnlyList<string>>());

    public bool Matches(IReadOnlyDictionary<string, string> tags)
    {
        foreach (var (tag, allowed) in Values)
        {
            if (!tags.TryGetValue(tag, out var v)) return false;
            if (allowed.Contains("*")) continue;
            if (!allowed.Contains(v)) return false;
        }
        return true;
    }
}

/// <summary>A cluster of facts: at least <see cref="MinCount"/> distinct subjects within a few days (three stations).</summary>
public sealed record ClusterSpec(string Fact, TagFilter Tags, int MinCount, double WithinDays, string Distinct);

/// <summary>
/// What a rule reads: signals of a kind, the facts of an observatory rule, or a cluster of facts.
/// </summary>
public sealed record RuleReads(string? Kind, string? Fact, TagFilter Tags, double MinIntensity, ClusterSpec? Cluster);

/// <summary>
/// How the intervals where a rule holds become events.
/// <para><see cref="Merge"/>: "frames" (consecutive frames only), "passes" (gaps shorter than the retrograde loop of the
/// body involved merge, so the three passes of a transit are one event), or a number of days.</para>
/// </summary>
/// <param name="Exact">Peaks are the moments of exactness: local minima of the signal's value (the orb, in degrees)
/// under <see cref="ExactOrb"/>, not maxima of intensity. Default for aspects and fixed stars, whose intensity barely
/// dips between the passes of a slow planet.</param>
public sealed record EventSpec(string Merge, double MergeDays, IReadOnlyList<string>? Subjects, double PeakMin, bool Exact = false, double ExactOrb = 0.3);

/// <summary>
/// Where a reading lands: body nodes (fixed, or looked up from tags in the school's correspondences), its valence and
/// quality (fixed, or <c>"tag:quality"</c> to take them from the aspect's nature), and its weight, optionally scaled
/// by tag values (<see cref="WeightByTag"/>: the Sun weighs more than Pluto on a natal point, "*" = any other value).
/// </summary>
public sealed record RuleLands(
    IReadOnlyList<string> Zones, IReadOnlyList<string> ZonesFrom, string Valence, string Quality, double Weight,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, double>> WeightByTag)
{
    public (string Valence, string Quality, double Weight) Resolve(IReadOnlyDictionary<string, string> tags)
    {
        var quality = Quality.StartsWith("tag:") ? tags.GetValueOrDefault(Quality[4..]) ?? "sensitivity" : Quality;
        var valence = Valence.StartsWith("tag:")
            ? (tags.GetValueOrDefault(Valence[4..]) switch
            {
                "tension" => Valences.Tension,
                "flow" => Valences.Support,
                _ => Valences.Mixed,
            })
            : Valence;
        var weight = Weight;
        foreach (var (tag, table) in WeightByTag)
        {
            var v = tags.GetValueOrDefault(tag);
            weight *= v is not null && table.TryGetValue(v, out var w) ? w : table.GetValueOrDefault("*", 1);
        }
        return (valence, quality, weight);
    }
}

/// <summary>
/// A rule, the same format for the observatory and the schools: reads → event → (lands). Texts are not here: they
/// live in the locale bundle under <c>rule.{Owner}.{Id}.name|why|detail</c>.
/// </summary>
/// <param name="Owner">"observatory" or the school id.</param>
/// <param name="EveryDays">For phenomena too fast for the life scan (the Moon), the known period in days.</param>
public sealed record EventRule(
    string Id, string Owner, string Family, RuleReads Reads, EventSpec Event, RuleLands? Lands, string Source,
    double? EveryDays)
{
    public const string ObservatoryOwner = "observatory";

    public string Key => $"{Owner}/{Id}";
    public string TextKey => $"rule.{Owner}.{Id}";
}

/// <summary>A relation between two body nodes, declared by a school (Fegato ↔ collera).</summary>
public sealed record BodyRelation(string Id, string School, string From, string To, string Kind);

/// <summary>
/// A school: a set of lean rules that turn signals and facts into readings on the body, its relations between
/// body nodes and its correspondences (symbol → nodes) used by <c>zonesFrom</c>. Texts are in the locale bundle under
/// <c>school.{Id}.*</c>.
/// </summary>
public sealed record School(
    string Id,
    string Version,
    string Icon,
    string Lineage,
    IReadOnlyList<string> Parents,
    IReadOnlyList<string> Requires,
    IReadOnlyList<string> References,
    IReadOnlyDictionary<string, IReadOnlyList<string>> Correspondences,
    IReadOnlyList<EventRule> Rules,
    IReadOnlyList<BodyRelation> Relations)
{
    /// <summary>Body nodes this school can reach (fixed zones, correspondences, relations).</summary>
    public IReadOnlySet<string> Covers { get; } = Rules.Where(r => r.Lands is not null).SelectMany(r => r.Lands!.Zones)
        .Concat(Correspondences.Values.SelectMany(v => v))
        .Concat(Relations.SelectMany(r => new[] { r.From, r.To }))
        .ToHashSet();
}

/// <summary>Everything that turns signals into events: the observatory and the schools.</summary>
public sealed class RuleBook(IReadOnlyList<EventRule> observatory, IReadOnlyList<School> schools)
{
    public IReadOnlyList<EventRule> Observatory { get; } = observatory;
    public IReadOnlyList<School> Schools { get; } = schools;

    private readonly Dictionary<string, School> _byId = schools.ToDictionary(s => s.Id);

    public School? School(string id) => _byId.GetValueOrDefault(id);

    /// <summary>Known school ids from a list, in catalog order; unknown ids are dropped.</summary>
    public IReadOnlyList<string> Normalize(IEnumerable<string> ids)
    {
        var wanted = ids.ToHashSet();
        return Schools.Where(s => wanted.Contains(s.Id)).Select(s => s.Id).ToList();
    }

    /// <summary>The observatory rules plus the rules of the given schools (all schools when null).</summary>
    public IReadOnlyList<EventRule> RulesFor(IEnumerable<string>? schoolIds)
    {
        var active = schoolIds is null ? Schools : Normalize(schoolIds).Select(id => _byId[id]);
        return Observatory.Concat(active.SelectMany(s => s.Rules)).ToList();
    }

    /// <summary>
    /// Fails fast on what would silently do nothing: unknown body nodes, unknown valences, reading rules on kinds no
    /// required influence emits, references to facts the observatory does not produce, unknown lineages.
    /// </summary>
    public IReadOnlyList<string> Validate(IEnumerable<InfluenceInfo> influences)
    {
        var infos = influences.ToList();
        var errors = new List<string>();
        var factIds = Observatory.Select(r => r.Id).ToHashSet();
        var allKinds = infos.SelectMany(i => i.Kinds.Select(k => k.Kind)).ToHashSet();

        void CheckRule(EventRule r, IReadOnlySet<string> kinds, School? school)
        {
            if (r.Reads.Kind is { } kind && !kinds.Contains(kind))
                errors.Add($"{r.Key}: reads kind '{kind}' that no {(school is null ? "registered" : "required")} influence emits");
            if (r.Reads.Fact is { } fact && !factIds.Contains(fact))
                errors.Add($"{r.Key}: reads fact '{fact}' that the observatory does not produce");
            if (r.Reads.Cluster is { } c && !factIds.Contains(c.Fact))
                errors.Add($"{r.Key}: clusters fact '{c.Fact}' that the observatory does not produce");
            if (r.Reads.Kind is null && r.Reads.Fact is null && r.Reads.Cluster is null)
                errors.Add($"{r.Key}: reads nothing");
            if (r.Lands is { } l)
            {
                if (!Valences.All.Contains(l.Valence) && !l.Valence.StartsWith("tag:")) errors.Add($"{r.Key}: unknown valence '{l.Valence}'");
                foreach (var z in l.Zones.Where(z => !BodyZones.All.Contains(z))) errors.Add($"{r.Key}: unknown body node '{z}'");
            }
            if (school is not null && r.Lands is null) errors.Add($"{r.Key}: a school rule must say where it lands");
            if (school is null && r.Lands is not null) errors.Add($"{r.Key}: an observatory rule produces facts, it cannot land on the body");
        }

        foreach (var r in Observatory) CheckRule(r, allKinds, null);
        foreach (var s in Schools)
        {
            var known = infos.Select(i => i.Id).ToHashSet();
            foreach (var req in s.Requires.Where(q => !known.Contains(q)))
                errors.Add($"{s.Id}: requires unregistered influence '{req}'");
            var kinds = infos.Where(i => s.Requires.Contains(i.Id)).SelectMany(i => i.Kinds.Select(k => k.Kind)).ToHashSet();
            foreach (var r in s.Rules) CheckRule(r, kinds, s);
            foreach (var (symbol, zones) in s.Correspondences)
            foreach (var z in zones.Where(z => !BodyZones.All.Contains(z)))
                errors.Add($"{s.Id}: correspondence '{symbol}' → unknown body node '{z}'");
            foreach (var rel in s.Relations)
            {
                if (!BodyZones.All.Contains(rel.From)) errors.Add($"{s.Id}/{rel.Id}: relation from unknown node '{rel.From}'");
                if (!BodyZones.All.Contains(rel.To)) errors.Add($"{s.Id}/{rel.Id}: relation to unknown node '{rel.To}'");
            }
            if (!Lineages.IsKnown(s.Lineage)) errors.Add($"{s.Id}: unknown lineage '{s.Lineage}'");
            foreach (var p in s.Parents.Where(p => !Lineages.IsKnown(p))) errors.Add($"{s.Id}: unknown parent lineage '{p}'");
            if (s.Rules.Select(r => r.Id).Distinct().Count() != s.Rules.Count) errors.Add($"{s.Id}: duplicate rule ids");
        }
        if (Observatory.Select(r => r.Id).Distinct().Count() != Observatory.Count) errors.Add("observatory: duplicate rule ids");
        return errors;
    }

    /// <summary>Every text key the rule book needs in a locale bundle.</summary>
    public IEnumerable<string> TextKeys()
    {
        foreach (var r in Observatory)
        {
            yield return $"{r.TextKey}.name";
            yield return $"{r.TextKey}.why";
        }
        foreach (var s in Schools)
        {
            yield return $"school.{s.Id}.name";
            yield return $"school.{s.Id}.tradition";
            yield return $"school.{s.Id}.description";
            foreach (var r in s.Rules)
            {
                yield return $"{r.TextKey}.name";
                yield return $"{r.TextKey}.why";
            }
            foreach (var rel in s.Relations) yield return $"relation.{s.Id}.{rel.Id}";
        }
    }

    public IReadOnlyList<string> MissingTexts(MessageBundle bundle) =>
        TextKeys().Where(k => !bundle.TryGet(k, out _)).ToList();
}

/// <summary>Parses rule files (JSON with comments). Pure: the API reads the files and hands the text in.</summary>
public static class RuleJson
{
    private static readonly JsonDocumentOptions DocOptions = new()
    {
        CommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    public static IReadOnlyList<EventRule> ParseObservatory(string json)
    {
        var root = JsonNode.Parse(json, documentOptions: DocOptions)!.AsObject();
        return Rules(root["rules"], EventRule.ObservatoryOwner, EventFamilies.Fact);
    }

    public static School ParseSchool(string json)
    {
        var root = JsonNode.Parse(json, documentOptions: DocOptions)!.AsObject();
        var id = Str(root, "id") ?? throw new FormatException("school without id");
        var correspondences = new Dictionary<string, IReadOnlyList<string>>();
        if (root["correspondences"] is JsonObject corr)
            foreach (var (k, v) in corr) correspondences[k] = StrList(v);
        var relations = new List<BodyRelation>();
        if (root["relations"] is JsonArray rels)
            foreach (var r in rels.OfType<JsonObject>())
                relations.Add(new BodyRelation(Str(r, "id")!, id, Str(r, "from")!, Str(r, "to")!, Str(r, "kind") ?? "governs"));
        return new School(
            id,
            Str(root, "version") ?? "1.0.0",
            Str(root, "icon") ?? $"school-{id}",
            Str(root, "lineage") ?? "",
            StrList(root["parents"]),
            StrList(root["requires"]),
            StrList(root["references"]),
            correspondences,
            Rules(root["rules"], id, EventFamilies.Reading),
            relations);
    }

    private static List<EventRule> Rules(JsonNode? node, string owner, string family)
    {
        var list = new List<EventRule>();
        if (node is not JsonArray arr) return list;
        foreach (var r in arr.OfType<JsonObject>())
        {
            var id = Str(r, "id") ?? throw new FormatException($"{owner}: rule without id");
            var reads = r["reads"] as JsonObject ?? throw new FormatException($"{owner}/{id}: rule without 'reads'");
            ClusterSpec? cluster = null;
            if (reads["cluster"] is JsonObject c)
            {
                cluster = new ClusterSpec(Str(c, "fact")!, Filter(c["tags"]), (int)(Num(c, "minCount") ?? 2),
                    Num(c, "withinDays") ?? 3, Str(c, "distinct") ?? "body");
            }
            var kind = Str(reads, "kind");
            var ev = r["event"] as JsonObject;
            var mergeNode = ev?["merge"];
            string merge;
            double mergeDays = 0;
            if (mergeNode is JsonValue mv && mv.TryGetValue<double>(out var days))
            {
                merge = "days";
                mergeDays = days;
            }
            else merge = (mergeNode?.GetValue<string>()) ?? DefaultMerge(kind);
            var exact = Str(ev, "peaks") is { } pk ? pk == "exact"
                : kind is SignalKinds.TransitAspect or SignalKinds.SkyAspect or SignalKinds.FixedStar;
            var spec = new EventSpec(merge, mergeDays, ev?["subjects"] is JsonArray ? StrList(ev["subjects"]) : null,
                Num(ev, "peakMin") ?? 0.9, exact, Num(ev, "exactOrb") ?? 0.3);
            RuleLands? lands = null;
            if (r["lands"] is JsonObject l)
            {
                var byTag = new Dictionary<string, IReadOnlyDictionary<string, double>>();
                if (l["weightByTag"] is JsonObject wbt)
                    foreach (var (tag, table) in wbt)
                        byTag[tag] = (table as JsonObject ?? []).ToDictionary(kv => kv.Key, kv => kv.Value!.GetValue<double>());
                lands = new RuleLands(StrList(l["zones"]), StrList(l["zonesFrom"]), Str(l, "valence") ?? Valences.Neutral,
                    Str(l, "quality") ?? "sensitivity", Num(l, "weight") ?? 0.5, byTag);
            }
            list.Add(new EventRule(
                id, owner, family,
                new RuleReads(kind, Str(reads, "fact"), Filter(reads["tags"]), Num(reads, "minIntensity") ?? 0, cluster),
                spec, lands, Str(r, "source") ?? "", Num(r, "everyDays")));
        }
        return list;
    }

    /// <summary>Transits, stations and retrogrades come back on their passes; everything else merges frame by frame.</summary>
    private static string DefaultMerge(string? kind) => kind switch
    {
        SignalKinds.TransitAspect or SignalKinds.Station or SignalKinds.Retrograde or SignalKinds.SkyAspect => "passes",
        _ => "frames",
    };

    private static TagFilter Filter(JsonNode? node)
    {
        if (node is not JsonObject o) return TagFilter.Any;
        var values = new Dictionary<string, IReadOnlyList<string>>();
        foreach (var (k, v) in o) values[k] = StrList(v);
        return new TagFilter(values);
    }

    private static string? Str(JsonObject? o, string name) =>
        o?[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    private static double? Num(JsonObject? o, string name) =>
        o?[name] is JsonValue v && v.TryGetValue<double>(out var d) ? d : null;

    private static IReadOnlyList<string> StrList(JsonNode? node) => node switch
    {
        JsonArray a => a.Select(x => x!.GetValue<string>()).ToList(),
        JsonValue v when v.TryGetValue<string>(out var s) => [s],
        _ => [],
    };
}

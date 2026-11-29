using System.Text.Json;
using Dendera.Core.I18n;
using Dendera.Core.Rules;

namespace Dendera.Core.Journal;

/// <summary>Something a person can say about a day.</summary>
/// <param name="Scale">presence (0/1), level (0–4), minutes, hours, count.</param>
/// <param name="Node">The body node it is felt on.</param>
/// <param name="Worse">+1 when more is worse, −1 when less is worse, 0 when neither.</param>
/// <param name="AbsentWhenSilent">A long text that does not mention it means it was not there (symptoms, not general levels).</param>
/// <param name="Confounder">Something the person did that explains a day by itself.</param>
public sealed record JournalParameter(string Code, string Group, string Scale, string Node, int Worse, bool AbsentWhenSilent, bool Confounder)
{
    public double Max => JournalVocabulary.Max(Scale);
}

/// <summary>The journal's vocabulary (<c>journal/parameters.json</c>, names in <c>locales/it/journal.json</c>).</summary>
public sealed class JournalVocabulary
{
    public static readonly IReadOnlyList<string> Scales = ["presence", "level", "minutes", "hours", "count"];

    /// <summary>Codes an eight-value journal used to have.</summary>
    public static readonly IReadOnlyDictionary<string, string> Legacy = new Dictionary<string, string>
    {
        ["energy"] = "energy", ["mood"] = "mood", ["sleep"] = "sleep-quality", ["focus"] = "focus",
        ["stress"] = "stress", ["gut"] = "digestion", ["head"] = "head-comfort", ["body"] = "body-comfort",
    };

    private readonly Dictionary<string, JournalParameter> _byCode;

    public IReadOnlyList<JournalParameter> All { get; }

    public JournalVocabulary(IReadOnlyList<JournalParameter> all)
    {
        All = all;
        _byCode = all.DistinctBy(p => p.Code).ToDictionary(p => p.Code);
    }

    public JournalParameter? Find(string code) => _byCode.GetValueOrDefault(code);

    /// <summary>The parameters of a person (the cycle only for female and intersex).</summary>
    public IReadOnlyList<JournalParameter> For(string? sex) => All.Where(p => p.Group != "cycle" || sex is "female" or "intersex").ToList();

    public static double Max(string scale) => scale switch { "presence" => 1, "level" => 4, "minutes" => 1440, "hours" => 24, _ => 50 };

    public static bool ValidValue(string scale, double v) =>
        v >= 0 && v <= Max(scale) && (scale is not ("presence" or "level" or "count") || v == Math.Floor(v));

    public static JournalVocabulary Parse(string json) =>
        new(JsonSerializer.Deserialize<List<JournalParameter>>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    /// <summary>What is wrong with the file or its texts (empty = fine).</summary>
    public IEnumerable<string> Validate(MessageBundle texts)
    {
        foreach (var g in All.GroupBy(p => p.Code).Where(g => g.Count() > 1)) yield return $"journal: '{g.Key}' twice";
        var nodes = BodyZones.Nodes.Select(n => n.Id).ToHashSet();
        foreach (var p in All)
        {
            if (!Scales.Contains(p.Scale)) yield return $"journal: '{p.Code}' has scale '{p.Scale}'";
            if (!nodes.Contains(p.Node)) yield return $"journal: '{p.Code}' is on unknown node '{p.Node}'";
            if (p.Worse is < -1 or > 1) yield return $"journal: '{p.Code}' has worse {p.Worse}";
            if (!texts.TryGet($"journal.parameter.{p.Code}", out _)) yield return $"missing text 'journal.parameter.{p.Code}'";
            if (!texts.TryGet($"journal.group.{p.Group}", out _)) yield return $"missing text 'journal.group.{p.Group}'";
        }
        foreach (var code in Legacy.Values.Where(c => Find(c) is null)) yield return $"journal: legacy code '{code}' missing";
    }

    /// <summary>How a day went, −1…+1, from its values (symptoms that are absent say nothing); null when nothing is said.</summary>
    public double? Tone(IEnumerable<(string Code, double Value)> values)
    {
        var parts = new List<double>();
        foreach (var (code, value) in values)
        {
            if (Find(code) is not { Worse: not 0 } p) continue;
            var full = p.Scale switch { "minutes" => 120, "hours" => 8, "count" => 4, _ => p.Max };
            var v = Math.Min(1, value / full);
            if (p.Worse < 0) parts.Add(v * 2 - 1);
            else if (v > 0) parts.Add(-v);
            else if (!p.AbsentWhenSilent) parts.Add(1);
        }
        return parts.Count == 0 ? null : Math.Round(parts.Average(), 2);
    }
}

using System.Text.Json;
using System.Text.RegularExpressions;

namespace Dendera.Core.Tests;

/// <summary>
/// Contracts between the backend and the frontend that would otherwise fail silently in the browser: every signal kind
/// has a visual (src/frontend/src/app/core/visuals.ts), every i18n key used by the UI exists in public/i18n/it.json,
/// every Material Symbol used is loaded by index.html.
/// </summary>
public class FrontendContractTests
{
    private static readonly string Frontend = Path.GetFullPath(Path.Combine(Content.Backend, "..", "frontend"));

    private static IEnumerable<string> Sources() =>
        Directory.GetFiles(Path.Combine(Frontend, "src", "app"), "*.ts", SearchOption.AllDirectories);

    [Fact]
    public void Every_signal_kind_has_a_visual()
    {
        var visuals = File.ReadAllText(Path.Combine(Frontend, "src", "app", "core", "visuals.ts"));
        var declared = Regex.Matches(visuals, @"^\s*'?([a-z][a-z0-9-]*)'?: \{ lane:", RegexOptions.Multiline)
            .Select(m => m.Groups[1].Value).ToHashSet();
        var missing = Influences.All.SelectMany(i => i.Kinds).Select(k => k.Kind).Distinct().Where(k => !declared.Contains(k)).ToList();
        Assert.Empty(missing);
    }

    [Fact]
    public void Every_ui_text_key_exists_in_italian()
    {
        var keys = new HashSet<string>();
        void Walk(JsonElement e, string path)
        {
            if (e.ValueKind == JsonValueKind.Object)
                foreach (var p in e.EnumerateObject()) Walk(p.Value, path.Length == 0 ? p.Name : $"{path}.{p.Name}");
            else keys.Add(path);
        }
        using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(Frontend, "public", "i18n", "it.json")));
        Walk(doc.RootElement, "");

        var used = new HashSet<string>();
        foreach (var f in Sources())
        {
            var s = File.ReadAllText(f);
            foreach (Match m in Regex.Matches(s, @"'([a-z]+(?:\.[a-zA-Z0-9]+)+)'\s*\|\s*t\b")) used.Add(m.Groups[1].Value);
            foreach (Match m in Regex.Matches(s, @"\.t\('([a-z]+(?:\.[a-zA-Z0-9]+)+)'")) used.Add(m.Groups[1].Value);
            foreach (Match m in Regex.Matches(s, @"key: '([a-z]+(?:\.[a-zA-Z0-9]+)+)'")) used.Add(m.Groups[1].Value);
            foreach (Match m in Regex.Matches(s, @"'([a-z]+(?:\.[a-zA-Z0-9]+)+)' : '([a-z]+(?:\.[a-zA-Z0-9]+)+)'"))
            {
                used.Add(m.Groups[1].Value);
                used.Add(m.Groups[2].Value);
            }
        }
        Assert.NotEmpty(used);
        Assert.Empty(used.Where(k => !keys.Contains(k)).OrderBy(k => k));
    }

    [Fact]
    public void Every_icon_used_is_loaded_by_index_html()
    {
        var index = File.ReadAllText(Path.Combine(Frontend, "src", "index.html"));
        var loaded = Regex.Match(index, "icon_names=([a-z0-9_,]+)&").Groups[1].Value.Split(',').ToList();
        Assert.Equal(loaded.OrderBy(x => x, StringComparer.Ordinal), loaded);
        var used = Sources().SelectMany(f =>
        {
            var s = File.ReadAllText(f);
            return Regex.Matches(s, @"icon: '([a-z0-9_]+)'").Concat(Regex.Matches(s, "app-icon name=\"([a-z0-9_]+)\""))
                .Concat(Regex.Matches(s, @"'(close_fullscreen|open_in_full)'")).Select(m => m.Groups[1].Value);
        }).ToHashSet();
        Assert.Empty(used.Where(u => !loaded.Contains(u)));
    }

    private static string Core(string name) => File.ReadAllText(Path.Combine(Frontend, "src", "app", "core", name));

    [Fact]
    public void Every_visual_names_a_3d_layer_a_section_and_an_instrument_that_exist()
    {
        var layers = Regex.Matches(File.ReadAllText(Path.Combine(Frontend, "src", "app", "components", "sky", "layer.ts")), @"\{ key: '([a-z]+)', sky:").Select(m => m.Groups[1].Value)
            .Concat(["bodies", "none"]).ToHashSet();
        var visuals = Regex.Matches(Core("visuals.ts"), @"sky: '([a-z]+)', section: '([a-z]+)', instrument: '([a-z]+)'");
        var sections = Regex.Match(Core("visuals.ts"), @"SECTIONS: ObservatorySection\[\] = \[([^\]]+)\]").Groups[1].Value;
        var instruments = Regex.Matches(Core("instruments.ts"), @"^  ([a-z]+): \(", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToHashSet();
        Assert.True(visuals.Count >= Influences.All.SelectMany(i => i.Kinds).Select(k => k.Kind).Distinct().Count());
        Assert.Empty(visuals.Select(m => m.Groups[1].Value).Where(v => !layers.Contains(v)).Distinct());
        Assert.All(visuals, m => Assert.Contains($"'{m.Groups[2].Value}'", sections));
        Assert.Empty(visuals.Select(m => m.Groups[3].Value).Where(v => !instruments.Contains(v)).Distinct());
    }

    [Fact]
    public void Every_body_node_falls_in_a_column_of_the_events()
    {
        var map = Regex.Match(Core("events-model.ts"), @"WHERE_OF: .*?\{(.*?)\n\};", RegexOptions.Singleline).Groups[1].Value;
        var known = Regex.Matches(map, @"'?([a-z0-9-]+)'?: '[a-z]+'").Select(m => m.Groups[1].Value).ToHashSet();
        Assert.Empty(Dendera.Core.Rules.BodyZones.Nodes.Where(n => !known.Contains(n.Id) && !known.Contains(n.Parent ?? "") && !known.Contains(n.Seat ?? "")).Select(n => n.Id));
    }

    [Fact]
    public void Every_story_scene_belongs_to_a_fact_of_the_observatory()
    {
        var map = Regex.Match(Core("visuals.ts"), @"STORY_SCENES: .*?\{(.*?)\n\};", RegexOptions.Singleline).Groups[1].Value;
        var scenes = Regex.Matches(map, @"^\s*'?([a-z-]+)'?: '([a-z]+)'", RegexOptions.Multiline);
        var facts = File.ReadAllText(Path.Combine(Content.Backend, "rules", "observatory.json"));
        Assert.NotEmpty(scenes);
        Assert.All(scenes, m => Assert.Contains($"\"id\": \"{m.Groups[1].Value}\"", facts));
    }
}

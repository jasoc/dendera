using Dendera.Core.Events;
using Dendera.Core.I18n;
using Dendera.Core.Rules;

namespace Dendera.Core.Tests;

/// <summary>The rule book and the Italian bundles as the API loads them (mirrors Dendera.Api ContentStore).</summary>
internal static class Content
{
    public static readonly string Backend = FindBackend();
    public static readonly RuleBook Book = LoadBook();
    public static readonly MessageBundle It = LoadBundle("it");

    private static string FindBackend()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "rules", "observatory.json"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("backend root (rules/observatory.json) not found");
    }

    private static RuleBook LoadBook()
    {
        var rules = Path.Combine(Backend, "rules");
        var observatory = RuleJson.ParseObservatory(File.ReadAllText(Path.Combine(rules, "observatory.json")));
        var schools = Directory.GetFiles(rules, "*.json")
            .Where(f => Path.GetFileName(f) != "observatory.json" && Path.GetFileNameWithoutExtension(f).Split('.').Length == 1)
            .OrderBy(f => f, StringComparer.Ordinal)
            .Select(f => RuleJson.ParseSchool(File.ReadAllText(f)))
            .ToList();
        return new RuleBook(observatory, schools);
    }

    private static MessageBundle LoadBundle(string locale)
    {
        var bundle = new MessageBundle(Lexicon.Messages.Messages);
        foreach (var f in Directory.GetFiles(Path.Combine(Backend, "locales", locale), "*.json").OrderBy(f => f, StringComparer.Ordinal))
            bundle.AddJson(File.ReadAllText(f));
        foreach (var f in Directory.GetFiles(Path.Combine(Backend, "rules"), $"*.{locale}.json").OrderBy(f => f, StringComparer.Ordinal))
            bundle.AddJson(File.ReadAllText(f));
        return bundle;
    }
}

public class ContentTests
{
    [Fact]
    public void Rule_book_is_valid_against_the_registered_influences()
    {
        Assert.Empty(Content.Book.Validate(Influences.All));
        Assert.Equal(["biometeorology", "chronobiology", "human-design", "tantric-yoga", "tcm", "traditional-astrology"],
            Content.Book.Schools.Select(s => s.Id).ToArray());
    }

    [Fact]
    public void Every_rule_school_and_relation_has_its_italian_texts()
    {
        Assert.Empty(Content.Book.MissingTexts(Content.It));
        foreach (var r in Content.Book.Observatory.Concat(Content.Book.Schools.SelectMany(s => s.Rules)))
        {
            Assert.True(Content.It.TryGet($"{r.TextKey}.why", out var why) && why.Length > 40, $"{r.Key}: the why paragraph is too short");
            Assert.False(string.IsNullOrWhiteSpace(r.Source), $"{r.Key}: no source");
        }
    }

    [Fact]
    public void Every_influence_and_kind_has_texts_and_a_signal_label()
    {
        foreach (var i in Influences.All)
        {
            Assert.True(Content.It.TryGet($"influence.{i.Id}.name", out _), i.Id);
            Assert.True(Content.It.TryGet($"influence.{i.Id}.description", out _), i.Id);
            foreach (var k in i.Kinds)
            {
                Assert.True(Content.It.TryGet($"kind.{k.Kind}", out _), $"kind.{k.Kind}");
                Assert.True(Content.It.TryGet($"signal.{k.Kind}", out _), $"signal.{k.Kind}");
            }
        }
    }

    [Fact]
    public void Body_nodes_have_names_descriptions_and_a_sound_hierarchy()
    {
        foreach (var n in BodyZones.Nodes)
        {
            Assert.True(Content.It.TryGet($"body.{n.Id}.name", out _), n.Id);
            Assert.True(Content.It.TryGet($"body.{n.Id}.description", out _), n.Id);
            if (n.Parent is not null) Assert.Contains(n.Parent, BodyZones.All);
            if (n.Seat is not null) Assert.Equal(BodyLayers.Soma, BodyZones.LayerOf(n.Seat));
            // No cycles: walking up ends at a root.
            var seen = new HashSet<string>();
            for (var p = n; p.Parent is not null; p = BodyZones.Node(p.Parent)) Assert.True(seen.Add(p.Id), $"cycle at {n.Id}");
        }
        foreach (var l in BodyLayers.All) Assert.True(Content.It.TryGet($"layer.{l}", out _), l);
        foreach (var l in Lineages.All) Assert.True(Content.It.TryGet($"lineage.{l.Id}.name", out _), l.Id);
    }

    [Fact]
    public void Validation_catches_unknown_nodes_and_facts()
    {
        var bad = RuleJson.ParseSchool("""
            { "id": "x", "lineage": "modern-science", "requires": ["ephemeris"],
              "rules": [ { "id": "a", "reads": { "kind": "placement" }, "lands": { "zones": ["nowhere"], "valence": "tension" } },
                         { "id": "b", "reads": { "fact": "nothing" }, "lands": { "zones": ["head"], "valence": "nope" } },
                         { "id": "c", "reads": { "kind": "geomagnetic" }, "lands": { "zones": ["head"], "valence": "tension" } } ] }
            """);
        var errors = new RuleBook(Content.Book.Observatory, [bad]).Validate(Influences.All);
        Assert.Contains(errors, e => e.Contains("unknown body node 'nowhere'"));
        Assert.Contains(errors, e => e.Contains("fact 'nothing'"));
        Assert.Contains(errors, e => e.Contains("unknown valence 'nope'"));
        Assert.Contains(errors, e => e.Contains("'geomagnetic' that no required influence emits"));
    }
}

public class LocalizerTests
{
    private static readonly Localizer L = new(new MessageBundle()
        .Add("hello", "Ciao {name}")
        .Add("passes", "{n, plural, =0 {nessun passaggio} one {1 passaggio} other {# passaggi}}")
        .Add("orb", "orb {v, number, 0.00}°")
        .Add("kind", "{k, select, fact {fatto} other {lettura}}")
        .Add("when", "il {t, date, d MMMM yyyy}")
        .Add("quote", "graffa '{' letterale"));

    [Fact]
    public void Renders_the_icu_subset()
    {
        Assert.Equal("Ciao Paride", L.T("hello", ("name", "Paride")));
        Assert.Equal("nessun passaggio", L.T("passes", ("n", 0)));
        Assert.Equal("1 passaggio", L.T("passes", ("n", 1)));
        Assert.Equal("3 passaggi", L.T("passes", ("n", 3)));
        Assert.Equal("orb 0,25°", L.T("orb", ("v", 0.25)));
        Assert.Equal("fatto", L.T("kind", ("k", "fact")));
        Assert.Equal("lettura", L.T("kind", ("k", "reading")));
        Assert.Equal("il 1 gennaio 2027", L.T("when", ("t", new DateTimeOffset(2027, 1, 1, 0, 0, 0, TimeSpan.Zero))));
        Assert.Equal("graffa { letterale", L.T("quote"));
        Assert.Equal("⟦missing⟧", L.T("missing"));
    }

    [Fact]
    public void Resolves_locales_to_italian()
    {
        Assert.Equal("it", Locales.Resolve("it-IT,en;q=0.8"));
        Assert.Equal("it", Locales.Resolve("en"));
        Assert.Equal("it", Locales.Resolve(null));
    }
}

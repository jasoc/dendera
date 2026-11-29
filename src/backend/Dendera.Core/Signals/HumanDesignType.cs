namespace Dendera.Core.Signals;

/// <summary>What Human Design calls a person, read from the natal chart.</summary>
/// <param name="Definition">How many separate groups the defined centres form.</param>
/// <param name="Cross">The four gates of the incarnation cross: Sun and Earth, conscious then of the design.</param>
public sealed record HumanDesignProfile(string Type, string Authority, string Profile, int Definition, IReadOnlyList<string> Cross);

public static class HumanDesignType
{
    private static readonly string[] Motors = ["hd-ego", "hd-sacral", "hd-solar-plexus", "hd-root"];

    public static HumanDesignProfile Of(HumanDesign.Chart chart)
    {
        var groups = new List<HashSet<string>>();
        foreach (var (a, b) in chart.DefinedChannels)
        {
            var (x, y) = (HumanDesign.CenterOf(a), HumanDesign.CenterOf(b));
            var touched = groups.Where(g => g.Contains(x) || g.Contains(y)).ToList();
            foreach (var g in touched) groups.Remove(g);
            groups.Add([x, y, .. touched.SelectMany(g => g)]);
        }
        var defined = chart.DefinedCenters;
        var voice = groups.FirstOrDefault(g => g.Contains("hd-throat"));
        var motorToThroat = voice is not null && Motors.Any(voice.Contains);
        var type = defined.Count == 0 ? "Reflector"
            : defined.Contains("hd-sacral") ? motorToThroat ? "Manifesting Generator" : "Generator"
            : motorToThroat ? "Manifestor" : "Projector";
        var authority = defined.Count == 0 ? "lunar"
            : defined.Contains("hd-solar-plexus") ? "emotional"
            : defined.Contains("hd-sacral") ? "sacral"
            : defined.Contains("hd-spleen") ? "splenic"
            : defined.Contains("hd-ego") ? "ego"
            : defined.Contains("hd-g") ? "self-projected" : "mental";
        HumanDesign.Activation Act(IReadOnlyList<HumanDesign.Activation> list, string body) => list.First(a => a.Body == body);
        var (sun, design) = (Act(chart.Personality, "sun"), Act(chart.Design, "sun"));
        return new HumanDesignProfile(type, authority, $"{sun.Line}/{design.Line}", groups.Count,
            new[] { sun, Act(chart.Personality, HumanDesign.Earth), design, Act(chart.Design, HumanDesign.Earth) }.Select(a => $"{a.Gate}.{a.Line}").ToList());
    }
}

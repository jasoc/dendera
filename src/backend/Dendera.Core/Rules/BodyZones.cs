namespace Dendera.Core.Rules;

/// <summary>A node of the body model: a place, a system, a temperament, an emotion or a faculty of the mind.</summary>
/// <param name="Id">Stable id used by rule files and the frontend.</param>
/// <param name="Layer">See <see cref="BodyLayers"/>.</param>
/// <param name="Seat">Where it lives in the body (a soma node), for the 3D view; null = the whole body.</param>
/// <param name="Parent">The node it belongs to in the hierarchy (system → organ → part); null = a root. The hierarchy
/// is the vocabulary's; relations between nodes of different layers (Fegato ↔ collera) belong to schools.</param>
/// <remarks>Names and descriptions are in the locale bundle (<c>locales/it/body.json</c>: <c>body.{id}.name</c>,
/// <c>body.{id}.description</c>).</remarks>
public sealed record BodyNode(string Id, string Layer, string? Seat, string? Parent);

public static class BodyLayers
{
    public const string Soma = "soma";
    public const string Systems = "systems";
    public const string Temperament = "temperament";
    public const string Emotions = "emotions";
    public const string Mind = "mind";
    public const string ZangFu = "zangfu";
    public const string Spirits = "spirits";
    public const string Substances = "substances";
    public const string Chakras = "chakras";
    public const string Nadis = "nadis";
    public const string Domains = "domains";
    public const string Doshas = "doshas";
    public const string Sephiroth = "sephiroth";
    public const string Members = "members";

    public static readonly IReadOnlyList<string> All =
        [Soma, Systems, Temperament, Emotions, Mind, ZangFu, Spirits, Substances, Chakras, Nadis, Domains, Doshas, Sephiroth, Members];
}

/// <summary>
/// The body model: the fixed vocabulary every school writes into (the "where" of a consequence), in layers.
/// Shared by rule files, the 2D body map (src/frontend/src/app/components/body-map.ts) and the 3D body
/// (src/frontend/src/app/components/body-3d/): changing an id means changing all of them.
/// The vocabulary is traditional (Neijing emotions, Galen's temperaments, the medieval cells of the brain)
/// with modern Italian words, so the schools can write their own relations into it.
/// </summary>
public static class BodyZones
{
    public static readonly IReadOnlyList<BodyNode> Nodes =
    [
        // Soma: places on the body, head to feet.
        new("brain", BodyLayers.Soma, null, "head"),
        new("head", BodyLayers.Soma, null, null),
        new("eyes", BodyLayers.Soma, null, "head"),
        new("ears", BodyLayers.Soma, null, "head"),
        new("nose", BodyLayers.Soma, null, "head"),
        new("mouth", BodyLayers.Soma, null, "head"),
        new("throat", BodyLayers.Soma, null, null),
        new("shoulders", BodyLayers.Soma, null, null),
        new("lungs", BodyLayers.Soma, null, "breath"),
        new("heart", BodyLayers.Soma, null, "circulation"),
        new("stomach", BodyLayers.Soma, null, "digestion"),
        new("solar-plexus", BodyLayers.Soma, null, "digestion"),
        new("liver", BodyLayers.Soma, null, "digestion"),
        new("gut", BodyLayers.Soma, null, "digestion"),
        new("kidneys", BodyLayers.Soma, null, "fluids"),
        new("pelvis", BodyLayers.Soma, null, null),
        new("thighs", BodyLayers.Soma, null, "legs"),
        new("knees", BodyLayers.Soma, null, "legs"),
        new("calves", BodyLayers.Soma, null, "legs"),
        new("feet", BodyLayers.Soma, null, "legs"),

        // Systems: the whole body.
        new("nervous-system", BodyLayers.Systems, null, null),
        new("circulation", BodyLayers.Systems, null, null),
        new("skeleton", BodyLayers.Systems, null, null),
        new("skin", BodyLayers.Systems, null, null),
        new("sinews", BodyLayers.Systems, null, "muscles"),
        new("muscles", BodyLayers.Systems, null, null),
        new("lymph", BodyLayers.Systems, null, null),
        new("sleep", BodyLayers.Systems, null, null),
        new("vitality", BodyLayers.Systems, null, null),
        // Grouping nodes of the hierarchy (system → organ → part).
        new("digestion", BodyLayers.Systems, "stomach", null),
        new("breath", BodyLayers.Systems, "lungs", null),
        new("fluids", BodyLayers.Systems, "kidneys", null),
        new("legs", BodyLayers.Systems, "thighs", null),

        // Temperament: Galen's four humors, each with its planets.
        new("sanguine", BodyLayers.Temperament, "heart", null),
        new("choleric", BodyLayers.Temperament, "liver", null),
        new("melancholic", BodyLayers.Temperament, "stomach", null),
        new("phlegmatic", BodyLayers.Temperament, "lungs", null),

        // Emotions: the seven emotions (qi qing) of Chinese medicine, each tied to an organ (Suwen 5 and 39).
        new("anger", BodyLayers.Emotions, "liver", null),
        new("joy", BodyLayers.Emotions, "heart", null),
        new("worry", BodyLayers.Emotions, "lungs", null),
        new("pensiveness", BodyLayers.Emotions, "stomach", null),
        new("grief", BodyLayers.Emotions, "lungs", null),
        new("fear", BodyLayers.Emotions, "kidneys", null),
        new("fright", BodyLayers.Emotions, "heart", null),

        // Mind: the three cells of the brain (medieval ventricle doctrine) and mood.
        new("imagination", BodyLayers.Mind, "brain", "brain"),
        new("reason", BodyLayers.Mind, "brain", "brain"),
        new("memory", BodyLayers.Mind, "brain", "brain"),
        new("mood", BodyLayers.Mind, "heart", null),

        // Zang-fu: the twelve organs of Chinese medicine, each with its meridian. Functions, not anatomy.
        new("zf-liver", BodyLayers.ZangFu, "liver", null),
        new("zf-gallbladder", BodyLayers.ZangFu, "liver", null),
        new("zf-heart", BodyLayers.ZangFu, "heart", null),
        new("zf-small-intestine", BodyLayers.ZangFu, "gut", null),
        new("zf-pericardium", BodyLayers.ZangFu, "heart", null),
        new("zf-triple-burner", BodyLayers.ZangFu, "solar-plexus", null),
        new("zf-spleen", BodyLayers.ZangFu, "stomach", null),
        new("zf-stomach", BodyLayers.ZangFu, "stomach", null),
        new("zf-lung", BodyLayers.ZangFu, "lungs", null),
        new("zf-large-intestine", BodyLayers.ZangFu, "gut", null),
        new("zf-kidney", BodyLayers.ZangFu, "kidneys", null),
        new("zf-bladder", BodyLayers.ZangFu, "pelvis", null),

        // The five spirits (wu shen), each housed in a zang organ (Suwen 23, Lingshu 8).
        new("shen", BodyLayers.Spirits, "heart", null),
        new("hun", BodyLayers.Spirits, "liver", null),
        new("po", BodyLayers.Spirits, "lungs", null),
        new("yi", BodyLayers.Spirits, "stomach", null),
        new("zhi", BodyLayers.Spirits, "kidneys", null),

        // Vital substances of Chinese medicine.
        new("qi", BodyLayers.Substances, null, null),
        new("xue", BodyLayers.Substances, "heart", null),
        new("yin", BodyLayers.Substances, null, null),
        new("yang", BodyLayers.Substances, null, null),
        new("jing", BodyLayers.Substances, "kidneys", null),
        new("jinye", BodyLayers.Substances, null, null),

        // Chakras of tantric yoga (Ṣaṭ-cakra-nirūpaṇa), bottom to top, and the three nadis.
        new("muladhara", BodyLayers.Chakras, "pelvis", null),
        new("svadhisthana", BodyLayers.Chakras, "pelvis", null),
        new("manipura", BodyLayers.Chakras, "solar-plexus", null),
        new("anahata", BodyLayers.Chakras, "heart", null),
        new("vishuddha", BodyLayers.Chakras, "throat", null),
        new("ajna", BodyLayers.Chakras, "brain", null),
        new("sahasrara", BodyLayers.Chakras, "brain", null),
        new("ida", BodyLayers.Nadis, null, null),
        new("pingala", BodyLayers.Nadis, null, null),
        new("sushumna", BodyLayers.Nadis, null, null),

        // Domains of life: the twelve houses of traditional astrology (Valens, Firmicus, Lilly), the person's life
        // rather than the body. Not places: they tint the aura.
        new("domain-1", BodyLayers.Domains, null, null),
        new("domain-2", BodyLayers.Domains, null, null),
        new("domain-3", BodyLayers.Domains, null, null),
        new("domain-4", BodyLayers.Domains, null, null),
        new("domain-5", BodyLayers.Domains, null, null),
        new("domain-6", BodyLayers.Domains, null, null),
        new("domain-7", BodyLayers.Domains, null, null),
        new("domain-8", BodyLayers.Domains, null, null),
        new("domain-9", BodyLayers.Domains, null, null),
        new("domain-10", BodyLayers.Domains, null, null),
        new("domain-11", BodyLayers.Domains, null, null),
        new("domain-12", BodyLayers.Domains, null, null),

        // The three doshas of Ayurveda (Ashtanga Hridaya, Sutrasthana 1 and 12), in their main seat.
        new("vata", BodyLayers.Doshas, "gut", null),
        new("pitta", BodyLayers.Doshas, "solar-plexus", null),
        new("kapha", BodyLayers.Doshas, "lungs", null),

        // The ten Sephiroth of the Tree of Life on the body of Adam Kadmon (Agrippa, De occulta philosophia III.10;
        // the Golden Dawn's planetary attributions).
        new("kether", BodyLayers.Sephiroth, "brain", null),
        new("chokmah", BodyLayers.Sephiroth, "brain", null),
        new("binah", BodyLayers.Sephiroth, "brain", null),
        new("chesed", BodyLayers.Sephiroth, "shoulders", null),
        new("geburah", BodyLayers.Sephiroth, "shoulders", null),
        new("tiphereth", BodyLayers.Sephiroth, "heart", null),
        new("netzach", BodyLayers.Sephiroth, "thighs", null),
        new("hod", BodyLayers.Sephiroth, "thighs", null),
        new("yesod", BodyLayers.Sephiroth, "pelvis", null),
        new("malkuth", BodyLayers.Sephiroth, "feet", null),

        // Steiner's four members of the human being (Theosophy, 1904; Occult Physiology, GA 128).
        new("physical-body", BodyLayers.Members, null, null),
        new("etheric-body", BodyLayers.Members, null, null),
        new("astral-body", BodyLayers.Members, null, null),
        new("ego", BodyLayers.Members, null, null),
    ];

    private static readonly Dictionary<string, BodyNode> ById = Nodes.ToDictionary(n => n.Id);

    /// <summary>Every node id, in model order (soma head to feet, then the inner layers).</summary>
    public static readonly IReadOnlyList<string> Ordered = Nodes.Select(n => n.Id).ToList();

    /// <summary>Places on the silhouette, head to feet.</summary>
    public static readonly IReadOnlyList<string> Local = Nodes.Where(n => n.Layer == BodyLayers.Soma).Select(n => n.Id).ToList();

    /// <summary>Everything that is not a place: systems and the inner layers (drawn as gauges in 2D).</summary>
    public static readonly IReadOnlyList<string> Systemic = Nodes.Where(n => n.Layer != BodyLayers.Soma).Select(n => n.Id).ToList();

    public static readonly IReadOnlySet<string> All = Ordered.ToHashSet();

    public static BodyNode Node(string id) => ById[id];

    public static string LayerOf(string id) => ById.TryGetValue(id, out var n) ? n.Layer : BodyLayers.Soma;

    /// <summary>The children of a node in the hierarchy.</summary>
    public static IEnumerable<BodyNode> Children(string id) => Nodes.Where(n => n.Parent == id);
}

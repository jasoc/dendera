using System.Reflection;
using Dendera.Core.I18n;

namespace Dendera.Core;

/// <summary>
/// Display names for every stable id (bodies, signs, aspects, zones, kinds, tag names), read from the locale bundle
/// <c>src/backend/locales/it/lexicon.json</c>, embedded in the Core so pure code (signal labels) can use it.
/// The API localizes through <see cref="Localizer"/>; this is the Core's read-only view of the default locale.
/// </summary>
public static class Lexicon
{
    private static readonly Lazy<MessageBundle> Bundle = new(() =>
    {
        var asm = typeof(Lexicon).Assembly;
        using var stream = asm.GetManifestResourceStream("locales.it.lexicon.json")
            ?? throw new InvalidOperationException("Embedded locale bundle locales.it.lexicon.json is missing.");
        using var reader = new StreamReader(stream);
        return new MessageBundle().AddJson(reader.ReadToEnd());
    });

    /// <summary>The embedded lexicon bundle of the default locale (keys "lexicon.*", "kind.*", "tag.*").</summary>
    public static MessageBundle Messages => Bundle.Value;

    public static string Name(string id) => Bundle.Value.TryGet($"lexicon.{id}", out var name) ? name : id;

    public static string Kind(string kind) => Bundle.Value.TryGet($"kind.{kind}", out var name) ? name : Name(kind);

    public static string Tag(string tag) => Bundle.Value.TryGet($"tag.{tag}", out var name) ? name : tag;
}

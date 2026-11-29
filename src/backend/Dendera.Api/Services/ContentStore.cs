using Dendera.Core;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Dendera.Core.Journal;
using Dendera.Core.Signals;

namespace Dendera.Api.Services;

/// <summary>
/// The content the API serves: the rule book (observatory + schools, from <c>rules/</c>) and the locale bundles
/// (<c>locales/{lang}/*.json</c> plus each rule file's <c>{name}.{lang}.json</c>). Loaded once, validated at startup:
/// a broken rule file or a missing text fails fast instead of rendering nothing.
/// </summary>
public sealed class ContentStore
{
    private readonly Dictionary<string, Localizer> _localizers = new();

    public RuleBook Book { get; }

    /// <summary>What the journal can record (<c>journal/parameters.json</c>).</summary>
    public JournalVocabulary Journal { get; }

    public ContentStore(string rulesDirectory, string localesDirectory, string journalDirectory, IEnumerable<InfluenceInfo> influences, ILogger<ContentStore> log)
    {
        var infos = influences.ToList();
        var observatory = RuleJson.ParseObservatory(File.ReadAllText(Path.Combine(rulesDirectory, "observatory.json")));
        var schools = Directory.GetFiles(rulesDirectory, "*.json")
            .Where(f => Path.GetFileName(f) != "observatory.json" && Path.GetFileNameWithoutExtension(f).Split('.').Length == 1)
            .OrderBy(f => f, StringComparer.Ordinal)
            .Select(f => RuleJson.ParseSchool(File.ReadAllText(f)))
            .ToList();
        Book = new RuleBook(observatory, schools);

        Journal = JournalVocabulary.Parse(File.ReadAllText(Path.Combine(journalDirectory, "parameters.json")));

        var errors = Book.Validate(infos).ToList();

        foreach (var locale in Locales.Supported)
        {
            var bundle = new MessageBundle(Lexicon.Messages.Messages);
            var dir = Path.Combine(localesDirectory, locale);
            if (Directory.Exists(dir))
                foreach (var f in Directory.GetFiles(dir, "*.json").OrderBy(f => f, StringComparer.Ordinal))
                    bundle.AddJson(File.ReadAllText(f));
            foreach (var f in Directory.GetFiles(rulesDirectory, $"*.{locale}.json").OrderBy(f => f, StringComparer.Ordinal))
                bundle.AddJson(File.ReadAllText(f));
            _localizers[locale] = new Localizer(bundle, locale);

            errors.AddRange(Journal.Validate(bundle).Select(e => $"[{locale}] {e}"));
            errors.AddRange(Book.MissingTexts(bundle).Select(k => $"[{locale}] missing text '{k}'"));
            errors.AddRange(infos.SelectMany(i => new[] { $"influence.{i.Id}.name", $"influence.{i.Id}.description" })
                .Where(k => !bundle.TryGet(k, out _)).Select(k => $"[{locale}] missing text '{k}'"));
        }

        if (errors.Count > 0)
            throw new InvalidOperationException("Rule book or locale bundles are broken:\n  " + string.Join("\n  ", errors));
        log.LogInformation("Loaded {Rules} observatory rules and {Schools} schools ({Locales})",
            observatory.Count, schools.Count, string.Join(", ", Locales.Supported));
    }

    public Localizer For(string? locale) => _localizers[Locales.Resolve(locale)];
}

using System.Globalization;
using System.Text;
using System.Text.Json;

namespace Dendera.Core.I18n;

/// <summary>
/// The locales Dendera ships. Only Italian exists for now; the layer is built so adding one means adding bundles,
/// not touching code.
/// </summary>
public static class Locales
{
    public const string Default = "it";

    public static readonly IReadOnlyList<string> Supported = [Default];

    /// <summary>The supported locale closest to a request ("it-IT" → "it"); anything unknown → the default.</summary>
    public static string Resolve(string? requested)
    {
        if (string.IsNullOrWhiteSpace(requested)) return Default;
        foreach (var part in requested.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var tag = part.Split(';')[0].Trim().ToLowerInvariant();
            var lang = tag.Split('-')[0];
            if (Supported.Contains(tag)) return tag;
            if (Supported.Contains(lang)) return lang;
        }
        return Default;
    }

    public static CultureInfo Culture(string locale) => CultureInfo.GetCultureInfo(locale switch
    {
        "it" => "it-IT",
        _ => locale,
    });
}

/// <summary>A flat set of messages (dotted keys) for one locale, built from nested JSON objects.</summary>
public sealed class MessageBundle
{
    private readonly Dictionary<string, string> _messages;

    public MessageBundle(IReadOnlyDictionary<string, string>? messages = null) =>
        _messages = messages is null ? new() : new Dictionary<string, string>(messages);

    public IReadOnlyDictionary<string, string> Messages => _messages;

    public bool TryGet(string key, out string message) => _messages.TryGetValue(key, out message!);

    /// <summary>Adds every leaf of a JSON document, its path joined by dots, under an optional prefix.</summary>
    public MessageBundle AddJson(string json, string? prefix = null)
    {
        using var doc = JsonDocument.Parse(json, new JsonDocumentOptions
        {
            CommentHandling = JsonCommentHandling.Skip,
            AllowTrailingCommas = true,
        });
        Flatten(doc.RootElement, prefix ?? "");
        return this;
    }

    public MessageBundle Add(string key, string message)
    {
        _messages[key] = message;
        return this;
    }

    private void Flatten(JsonElement e, string path)
    {
        switch (e.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var p in e.EnumerateObject()) Flatten(p.Value, path.Length == 0 ? p.Name : $"{path}.{p.Name}");
                break;
            case JsonValueKind.String:
                _messages[path] = e.GetString()!;
                break;
            case JsonValueKind.Array:
                var i = 0;
                foreach (var item in e.EnumerateArray()) Flatten(item, $"{path}.{i++}");
                break;
            default:
                _messages[path] = e.ToString();
                break;
        }
    }
}

/// <summary>
/// Renders messages of one locale. The syntax is a subset of ICU MessageFormat, the same on the frontend
/// (src/frontend/src/app/core/i18n.ts): <c>{name}</c>, <c>{n, number}</c>, <c>{n, number, 0.0}</c>,
/// <c>{n, plural, =0 {…} one {# cosa} other {# cose}}</c>, <c>{v, select, a {…} other {…}}</c>,
/// <c>{t, date, d MMMM yyyy}</c>. A missing key renders as <c>⟦key⟧</c>, so it shows up instead of hiding.
/// </summary>
public sealed class Localizer(MessageBundle bundle, string locale = Locales.Default)
{
    public string Locale { get; } = locale;
    public CultureInfo Culture { get; } = Locales.Culture(locale);
    public MessageBundle Bundle { get; } = bundle;

    public bool Has(string key) => Bundle.TryGet(key, out _);

    public string T(string key, IReadOnlyDictionary<string, object?>? args = null) =>
        Bundle.TryGet(key, out var message) ? Format(message, args) : $"⟦{key}⟧";

    public string T(string key, params (string Name, object? Value)[] args) =>
        T(key, args.ToDictionary(a => a.Name, a => a.Value));

    /// <summary>The message if the key exists, otherwise null (for optional texts).</summary>
    public string? TryT(string key, IReadOnlyDictionary<string, object?>? args = null) =>
        Bundle.TryGet(key, out var message) ? Format(message, args) : null;

    public string Format(string message, IReadOnlyDictionary<string, object?>? args)
    {
        var sb = new StringBuilder();
        var i = 0;
        Render(message, ref i, args ?? new Dictionary<string, object?>(), sb, null, stopAtBrace: false);
        return sb.ToString();
    }

    private void Render(string s, ref int i, IReadOnlyDictionary<string, object?> args, StringBuilder sb, double? hash, bool stopAtBrace)
    {
        while (i < s.Length)
        {
            var c = s[i];
            if (c == '}' && stopAtBrace) return;
            if (c == '\'' && i + 1 < s.Length && s[i + 1] is '{' or '}' or '\'')
            {
                sb.Append(s[i + 1]);
                i += 2;
                if (s[i - 1] != '\'' && i < s.Length && s[i] == '\'') i++; // '{' quoted: skip the closing quote
                continue;
            }
            if (c == '#' && hash is { } h)
            {
                sb.Append(h.ToString("0.##", Culture));
                i++;
                continue;
            }
            if (c != '{')
            {
                sb.Append(c);
                i++;
                continue;
            }
            i++; // past '{'
            var name = ReadToken(s, ref i);
            SkipSpaces(s, ref i);
            args.TryGetValue(name, out var value);
            if (i < s.Length && s[i] == '}')
            {
                i++;
                sb.Append(Plain(value));
                continue;
            }
            if (i < s.Length && s[i] == ',') i++;
            SkipSpaces(s, ref i);
            var type = ReadToken(s, ref i);
            SkipSpaces(s, ref i);
            if (i < s.Length && s[i] == ',') i++;
            SkipSpaces(s, ref i);
            switch (type)
            {
                case "number":
                {
                    var pattern = ReadUntilBrace(s, ref i).Trim();
                    var d = ToDouble(value);
                    sb.Append(d is null ? Plain(value) : d.Value.ToString(pattern.Length == 0 ? "0.##" : pattern, Culture));
                    break;
                }
                case "date":
                {
                    var pattern = ReadUntilBrace(s, ref i).Trim();
                    sb.Append(value switch
                    {
                        DateTimeOffset t => t.ToString(pattern.Length == 0 ? "d MMMM yyyy" : pattern, Culture),
                        DateTime t => t.ToString(pattern.Length == 0 ? "d MMMM yyyy" : pattern, Culture),
                        DateOnly t => t.ToString(pattern.Length == 0 ? "d MMMM yyyy" : pattern, Culture),
                        _ => Plain(value),
                    });
                    break;
                }
                case "plural":
                case "select":
                {
                    var options = ReadOptions(s, ref i);
                    var n = ToDouble(value);
                    string? chosen = null;
                    if (type == "plural" && n is { } num)
                    {
                        var exact = $"={num.ToString(CultureInfo.InvariantCulture)}";
                        chosen = options.TryGetValue(exact, out var ex) ? ex
                            : options.TryGetValue(PluralCategory(num), out var cat) ? cat
                            : options.GetValueOrDefault("other");
                    }
                    else
                    {
                        var key = Plain(value);
                        chosen = options.TryGetValue(key, out var sel) ? sel : options.GetValueOrDefault("other");
                    }
                    if (chosen is not null)
                    {
                        var j = 0;
                        Render(chosen, ref j, args, sb, type == "plural" ? n : hash, stopAtBrace: false);
                    }
                    break;
                }
                default:
                    ReadUntilBrace(s, ref i);
                    sb.Append(Plain(value));
                    break;
            }
            if (i < s.Length && s[i] == '}') i++;
        }
    }

    /// <summary>Italian (and English) plural rule: 1 → one, anything else → other.</summary>
    private static string PluralCategory(double n) => Math.Abs(n - 1) < 1e-9 ? "one" : "other";

    private Dictionary<string, string> ReadOptions(string s, ref int i)
    {
        var options = new Dictionary<string, string>();
        while (i < s.Length && s[i] != '}')
        {
            SkipSpaces(s, ref i);
            if (i >= s.Length || s[i] == '}') break;
            var key = ReadToken(s, ref i);
            SkipSpaces(s, ref i);
            if (i >= s.Length || s[i] != '{') break;
            var start = ++i;
            var depth = 1;
            while (i < s.Length && depth > 0)
            {
                if (s[i] == '\'' && i + 1 < s.Length && s[i + 1] is '{' or '}') { i += 2; continue; }
                if (s[i] == '{') depth++;
                else if (s[i] == '}') depth--;
                if (depth > 0) i++;
            }
            options[key] = s[start..i];
            i++; // past the option's '}'
            SkipSpaces(s, ref i);
        }
        return options;
    }

    private static string ReadToken(string s, ref int i)
    {
        var start = i;
        while (i < s.Length && !char.IsWhiteSpace(s[i]) && s[i] is not (',' or '{' or '}')) i++;
        return s[start..i];
    }

    private static string ReadUntilBrace(string s, ref int i)
    {
        var start = i;
        while (i < s.Length && s[i] != '}') i++;
        return s[start..i];
    }

    private static void SkipSpaces(string s, ref int i)
    {
        while (i < s.Length && char.IsWhiteSpace(s[i])) i++;
    }

    private static double? ToDouble(object? v) => v switch
    {
        null => null,
        double d => d,
        float f => f,
        int n => n,
        long n => n,
        decimal m => (double)m,
        string str when double.TryParse(str, NumberStyles.Float, CultureInfo.InvariantCulture, out var p) => p,
        _ => null,
    };

    private string Plain(object? v) => v switch
    {
        null => "",
        double d => d.ToString("0.##", Culture),
        float f => f.ToString("0.##", Culture),
        DateTimeOffset t => t.ToString("d MMMM yyyy", Culture),
        _ => Convert.ToString(v, Culture) ?? "",
    };
}

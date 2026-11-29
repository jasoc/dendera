using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Dendera.Api.Data;
using Dendera.Core.I18n;
using Dendera.Core.Journal;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>The journal as the rest of the app reads it: one value per day and code.</summary>
public sealed class JournalService(DenderaDb db, ContentStore content)
{
    private const string ConsentKey = "journal.llm";

    public async Task<bool> ConsentAsync(CancellationToken ct) => (await db.Settings.FindAsync([ConsentKey], ct))?.Value == "true";

    public async Task SetConsentAsync(bool on, CancellationToken ct)
    {
        var row = await db.Settings.FindAsync([ConsentKey], ct);
        if (row is null) db.Settings.Add(row = new AppSetting { Key = ConsentKey });
        row.Value = on ? "true" : "false";
        await db.SaveChangesAsync(ct);
    }

    /// <summary>The person's own word beats the reader's, the reader's beats silence.</summary>
    private static int Rank(JournalObservation o) => o.Source is "user" || o.Status == "edited" ? 4 : o.Source switch { "chip" => 3, "llm" or "mock" => 2, _ => 1 };

    /// <summary>The observation that counts for each code of a day.</summary>
    public static IReadOnlyDictionary<string, JournalObservation> Effective(IEnumerable<JournalObservation> day) =>
        day.Where(o => o.Status != "rejected" && o.Code != "other").GroupBy(o => o.Code)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(Rank).ThenByDescending(o => Rank(o) >= 3 ? o.Id : 0).ThenByDescending(o => o.Value).First());

    public async Task<IReadOnlyDictionary<DateOnly, IReadOnlyDictionary<string, double>>> ValuesAsync(int profileId, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        var rows = await Rows(profileId, from, to).ToListAsync(ct);
        return rows.GroupBy(o => o.Date).ToDictionary(g => g.Key,
            g => (IReadOnlyDictionary<string, double>)Effective(g).ToDictionary(e => e.Key, e => e.Value.Value));
    }

    public IQueryable<JournalObservation> Rows(int profileId, DateOnly? from, DateOnly? to) => db.Observations.AsNoTracking()
        .Where(o => o.ProfileId == profileId && (from == null || o.Date >= from) && (to == null || o.Date <= to));

    /// <summary>The vocabulary of a person: the common one and their own parameters, with names.</summary>
    public async Task<IReadOnlyList<ParameterView>> VocabularyAsync(Profile p, Localizer l, CancellationToken ct)
    {
        var own = await db.JournalCustoms.Where(c => c.ProfileId == p.Id).ToListAsync(ct);
        return content.Journal.For(p.Sex).Select(x => new ParameterView(x.Code, l.T($"journal.parameter.{x.Code}"), x.Group, l.T($"journal.group.{x.Group}"),
                x.Scale, x.Node, x.Worse, x.Confounder))
            .Concat(own.Select(c => new ParameterView(c.Code, c.Name, "own", l.T("journal.group.own"), c.Scale, "vitality", 0, false))).ToList();
    }
}

public sealed record ParameterView(string Code, string Name, string Group, string GroupName, string Scale, string Node, int Worse, bool Confounder);

/// <summary>Texts waiting to be read.</summary>
public sealed class JournalReadQueue
{
    private readonly Channel<long> _channel = Channel.CreateUnbounded<long>();
    public void Add(long textId) => _channel.Writer.TryWrite(textId);
    public IAsyncEnumerable<long> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}

/// <summary>Reads the saved texts in background, one at a time.</summary>
public sealed class JournalReaderWorker(JournalReadQueue queue, IServiceScopeFactory scopes, ILogger<JournalReaderWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var id in queue.ReadAllAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<JournalReader>().ReadAsync(id, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Journal text {Id} not read", id); }
        }
    }
}

/// <summary>
/// Turns a text into observations with the LLM, only after consent. The model sees the text, its date and the
/// vocabulary, never the events: what it reads must not know what the sky was doing.
/// </summary>
public sealed class JournalReader(DenderaDb db, LlmClient llm, ContentStore content, JournalService journal, TimeProvider clock)
{
    public const string Version = "1";
    public const int LongText = 12;
    public const double MinConfidence = 0.4;

    private sealed record Read(string Code, double Value, string Quote, TimeOnly? Onset, double Confidence);

    public async Task ReadAsync(long textId, CancellationToken ct)
    {
        if (await db.JournalTexts.FindAsync([textId], ct) is not { } text || text.Source != "user") return;
        if (!await journal.ConsentAsync(ct)) return;
        var p = await db.Profiles.SingleAsync(x => x.Id == text.ProfileId, ct);
        var l = content.For(p.Language);
        var vocabulary = await journal.VocabularyAsync(p, l, ct);
        var before = text.Text;
        try
        {
            var user = LlmClient.Prompt(p.Language, "journal").Replace("{date}", text.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))
                .Replace("{vocabulary}", JsonSerializer.Serialize(vocabulary.Select(v => new { v.Code, v.Name, v.Scale }), Json.Options))
                .Replace("{text}", text.Text);
            var (answer, _) = await llm.AskAsync($"journal {text.Date:yyyy-MM-dd}", "", user, p.Language, ct);
            var (read, other) = Parse(answer, text.Text, vocabulary.ToDictionary(v => v.Code, v => v.Scale));
            await db.Entry(text).ReloadAsync(ct);
            if (text.Text != before) return; // rewritten meanwhile: the new text is in the queue
            await StoreAsync(text, read, other, p.Sex, ct);
            text.ExtractedAt = clock.GetUtcNow();
            text.ExtractError = null;
        }
        catch (Exception ex) when (ex is NarratorException or JsonException)
        {
            text.ExtractError = ex is NarratorException ? ex.Message : l.T("error.narratorInvalid");
        }
        await db.SaveChangesAsync(ct);
    }

    private static string Squash(string s) => string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();

    /// <summary>Drops unknown codes, values out of scale, quotes that are not in the text and low confidence.</summary>
    private static (IReadOnlyList<Read> Read, IReadOnlyList<string> Other) Parse(string answer, string text, IReadOnlyDictionary<string, string> scales)
    {
        var json = answer.Trim();
        if (json.StartsWith("```")) json = json.Trim('`').Replace("json\n", "", StringComparison.OrdinalIgnoreCase).Trim();
        var root = JsonNode.Parse(json) as JsonObject ?? throw new JsonException();
        var flat = Squash(text);
        bool Said(string q) => q.Trim().Length > 0 && flat.Contains(Squash(q));
        double? Number(JsonNode? n) => n is JsonValue v && v.TryGetValue<double>(out var d) ? d : null;
        var read = new List<Read>();
        foreach (var o in (root["observations"] as JsonArray ?? []).OfType<JsonObject>())
        {
            var code = o["code"]?.ToString() ?? "";
            var quote = o["quote"]?.ToString() ?? "";
            if (!scales.TryGetValue(code, out var scale) || Number(o["value"]) is not { } value || !JournalVocabulary.ValidValue(scale, value)) continue;
            var confidence = Number(o["confidence"]) ?? 0;
            if (confidence < MinConfidence || !Said(quote)) continue;
            TimeOnly? onset = TimeOnly.TryParseExact(o["onset"]?.ToString(), "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var t) ? t : null;
            read.Add(new Read(code, value, quote, onset, Math.Min(1, confidence)));
        }
        var other = (root["other"] as JsonArray ?? []).Select(x => x?.ToString() ?? "").Where(Said).Distinct().ToList();
        return (read.OrderByDescending(r => r.Confidence).DistinctBy(r => r.Code).ToList(), other);
    }

    private async Task StoreAsync(JournalText text, IReadOnlyList<Read> read, IReadOnlyList<string> other, string? sex, CancellationToken ct)
    {
        var mine = await db.Observations.Where(o => o.TextId == text.Id).ToListAsync(ct);
        // The person's corrections and rejections survive a new reading.
        db.Observations.RemoveRange(mine.Where(o => o.Status == "proposed" && o.Source is ("llm" or "implied")));
        var kept = mine.Where(o => o.Status != "proposed" || o.Source is not ("llm" or "implied")).ToList();
        var taken = kept.Where(o => o.Code != "other").Select(o => o.Code).ToHashSet();
        void Add(string code, double value, string? quote, TimeOnly? onset, double confidence, string source) => db.Observations.Add(new JournalObservation
        {
            ProfileId = text.ProfileId, Date = text.Date, TextId = text.Id, Code = code, Value = value, Quote = quote, Onset = onset,
            Confidence = confidence, Source = source, ExtractorVersion = Version,
        });
        foreach (var r in read.Where(r => taken.Add(r.Code))) Add(r.Code, r.Value, r.Quote, r.Onset, r.Confidence, "llm");
        foreach (var o in other.Where(o => !kept.Any(k => k.Quote == o))) Add("other", 1, o, null, 1, "llm");
        // A text long enough tells what hurts: what it does not mention was not there.
        if (text.Text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Length >= LongText)
            foreach (var p in content.Journal.For(sex).Where(p => p.AbsentWhenSilent && taken.Add(p.Code))) Add(p.Code, 0, null, null, 1, "implied");
    }
}

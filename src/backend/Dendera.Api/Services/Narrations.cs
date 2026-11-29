using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <param name="Title">A short heading (long texts only).</param>
/// <param name="Items">A list inside the paragraph, after its text.</param>
public sealed record NarrationParagraph(string? Title, string Text, IReadOnlyList<string> Items, IReadOnlyList<string> Cites);

public sealed record NarrationView(
    string Kind, string Subject, string Language, int Number, string Trigger, string Model, DateTimeOffset CreatedAt,
    string Headline, IReadOnlyList<NarrationParagraph> Paragraphs, IReadOnlyList<string> Journal);

/// <summary>An event a text told, for its links.</summary>
public sealed record CitedView(string Key, string RuleKey, string Title, DateTimeOffset Start, DateTimeOffset End, int Tier);

public sealed record VersionView(int Number, string Trigger, string Model, DateTimeOffset CreatedAt);

/// <summary>What a narration is written from.</summary>
/// <param name="Told">The events given to the model, strongest first.</param>
/// <param name="All">Every event of the period (to say what changed later).</param>
/// <param name="Label">What the prompt calls the subject (a date, a span).</param>
/// <param name="Extra">More data for the model (the person's portrait), with the ids it may cite (<paramref name="ExtraIds"/>).</param>
/// <param name="Already">Headlines of the wider levels, not to be repeated.</param>
public sealed record GlanceInputs(
    ProfileContext Context, string Label, DateTimeOffset From, DateTimeOffset To, IReadOnlyList<EventView> Told, IReadOnlyList<EventView> All,
    IReadOnlyList<object> Journal, IReadOnlyList<string> Already, object? Extra = null, IReadOnlySet<string>? ExtraIds = null);

/// <summary>Documents and versions in the database: reading never computes nor calls the model.</summary>
public sealed class NarrationStore(DenderaDb db, TimeProvider clock)
{
    public async Task<IReadOnlyList<VersionView>> VersionsAsync(int profileId, string kind, string subject, string lang, CancellationToken ct) =>
        await Versions(profileId, kind, subject, lang).OrderByDescending(v => v.Number)
            .Select(v => new VersionView(v.Number, v.Trigger, v.Model, v.CreatedAt)).ToListAsync(ct);

    public async Task<NarrationView?> GetAsync(int profileId, string kind, string subject, string lang, int? number, CancellationToken ct) =>
        await RowAsync(profileId, kind, subject, lang, number, ct) is { } v ? View(kind, subject, lang, v) : null;

    public static IReadOnlyList<CitedView> Cited(NarrationVersion? v) => v is null ? [] : (JsonSerializer.Deserialize<List<ToldEvent>>(v.InputsJson, Json.Options) ?? [])
        .Select(t => new CitedView(EventMatch.Key(t.RuleKey, t.SubjectKey, t.Peaks.Count > 0 ? t.Peaks[0] : t.Start), t.RuleKey, t.Title, t.Start, t.End, t.Tier)).ToList();

    public Task<NarrationVersion?> RowAsync(int profileId, string kind, string subject, string lang, int? number, CancellationToken ct) =>
        Versions(profileId, kind, subject, lang).Where(v => number == null || v.Number == number).OrderByDescending(v => v.Number).FirstOrDefaultAsync(ct);

    private IQueryable<NarrationVersion> Versions(int profileId, string kind, string subject, string lang) =>
        from n in db.Narrations
        join v in db.NarrationVersions on n.Id equals v.NarrationId
        where n.ProfileId == profileId && n.Kind == kind && n.Subject == subject && n.Language == lang
        select v;

    public async Task<NarrationView> AppendAsync(int profileId, string kind, string subject, string lang, NarrationVersion version, CancellationToken ct)
    {
        var doc = await db.Narrations.SingleOrDefaultAsync(n => n.ProfileId == profileId && n.Kind == kind && n.Subject == subject && n.Language == lang, ct);
        if (doc is null)
        {
            db.Narrations.Add(doc = new Narration { ProfileId = profileId, Kind = kind, Subject = subject, Language = lang });
            await db.SaveChangesAsync(ct);
        }
        version.NarrationId = doc.Id;
        version.Number = (await db.NarrationVersions.Where(v => v.NarrationId == doc.Id).MaxAsync(v => (int?)v.Number, ct) ?? 0) + 1;
        if (version.CreatedAt == default) version.CreatedAt = clock.GetUtcNow();
        db.NarrationVersions.Add(version);
        await db.SaveChangesAsync(ct);
        return View(kind, subject, lang, version);
    }

    private static NarrationView View(string kind, string subject, string lang, NarrationVersion v)
    {
        var root = JsonNode.Parse(v.Json) as JsonObject ?? [];
        return new NarrationView(kind, subject, lang, v.Number, v.Trigger, v.Model, v.CreatedAt, root["headline"]?.ToString() ?? "",
            (root["paragraphs"] as JsonArray ?? []).OfType<JsonObject>().Select(p => new NarrationParagraph(
                p["title"]?.ToString(), p["text"]?.ToString() ?? "", (p["items"] as JsonArray ?? []).Select(i => i?.ToString() ?? "").ToList(), (p["cites"] as JsonArray ?? []).Select(c => c!.ToString()).ToList())).ToList(),
            (root["journal"] as JsonArray ?? []).Select(j => j!.ToString()).ToList());
    }
}

/// <summary>One writer at a time per document, and the documents that just failed (shared by every request).</summary>
public sealed class NarrationLocks
{
    public static readonly TimeSpan FailurePause = TimeSpan.FromHours(6);
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new();
    private readonly ConcurrentDictionary<string, DateTimeOffset> _failures = new();

    public static string Key(int profileId, string kind, string subject, string lang) => $"{profileId}:{kind}:{subject}:{lang}";

    public async Task<IDisposable> EnterAsync(string key, CancellationToken ct)
    {
        var s = _locks.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));
        await s.WaitAsync(ct);
        return new Releaser(s);
    }

    public void Failed(string key, DateTimeOffset at) => _failures[key] = at;
    public bool Paused(string key, DateTimeOffset now) => _failures.TryGetValue(key, out var at) && now - at < FailurePause;

    private sealed class Releaser(SemaphoreSlim s) : IDisposable
    {
        public void Dispose() => s.Release();
    }
}

/// <summary>Turns inputs into a new version: the model writes the words, Dendera keeps only what cites its events.</summary>
public sealed class NarrationWriter(NarrationStore store, NarrationLocks locks, LlmClient llm, ContentStore content, TimeProvider clock)
{
    /// <summary>Writes only when no version exists (all the scheduler uses).</summary>
    public async Task<NarrationView> EnsureAsync(int profileId, string kind, string subject, string lang, Func<Task<GlanceInputs>> inputs, CancellationToken ct)
    {
        // Made-up development texts do not count as written.
        async Task<NarrationView?> Written() => await store.GetAsync(profileId, kind, subject, lang, null, ct) is { Trigger: not "mock" } n ? n : null;
        if (await Written() is { } done) return done;
        using var _ = await locks.EnterAsync(NarrationLocks.Key(profileId, kind, subject, lang), ct);
        return await Written()
            ?? await WriteLockedAsync(profileId, kind, subject, lang, "first", await inputs(), ct);
    }

    /// <summary>Always a new version.</summary>
    public async Task<NarrationView> WriteAsync(int profileId, string kind, string subject, string lang, Func<Task<GlanceInputs>> inputs, CancellationToken ct)
    {
        using var _ = await locks.EnterAsync(NarrationLocks.Key(profileId, kind, subject, lang), ct);
        var last = await store.RowAsync(profileId, kind, subject, lang, null, ct);
        var given = await inputs();
        var trigger = last is null ? "first" : Reasons(kind, last, given).Count > 0 ? "refresh" : "manual";
        return await WriteLockedAsync(profileId, kind, subject, lang, trigger, given, ct);
    }

    private async Task<NarrationView> WriteLockedAsync(int profileId, string kind, string subject, string lang, string trigger, GlanceInputs given, CancellationToken ct)
    {
        var prompt = LlmClient.Prompt(lang, kind);
        var system = LlmClient.Prompt(lang, "system");
        var user = prompt.Replace("{date}", given.Label).Replace("{payload}", JsonSerializer.Serialize(Payload(given), Json.Options));
        var valid = given.Told.Select(e => e.Key).Concat(given.ExtraIds ?? new HashSet<string>()).ToHashSet();
        try
        {
            for (var attempt = 0; ; attempt++)
            {
                var (answer, model) = await llm.AskAsync($"{kind} {subject}", system, user, lang, ct);
                if (Validate(answer, valid) is { } clean)
                    return await store.AppendAsync(profileId, kind, subject, lang,
                        Version(trigger, model, Hash(system + prompt), clean, given), ct);
                if (attempt == 1) throw new NarratorException(content.For(lang).T("error.narratorInvalid"));
            }
        }
        catch (NarratorException)
        {
            locks.Failed(NarrationLocks.Key(profileId, kind, subject, lang), clock.GetUtcNow());
            throw;
        }
    }

    public static NarrationVersion Version(string trigger, string model, string promptVersion, JsonObject json, GlanceInputs given) => new()
    {
        Trigger = trigger, Model = model, PromptVersion = promptVersion, Json = json.ToJsonString(Json.Options),
        InputsJson = JsonSerializer.Serialize(given.Told.Select(Told), Json.Options),
        ContextJson = JsonSerializer.Serialize(Context(given.Context), Json.Options),
    };

    private sealed record WrittenIn(IReadOnlyList<string> Schools, string Profile);

    private static WrittenIn Context(ProfileContext c) => new(c.Schools.Select(s => s.Id).Order(StringComparer.Ordinal).ToList(), Hash(c.Fingerprint));

    public static ToldEvent Told(EventView e) => new(e.RuleKey, e.SubjectKey, e.Title, e.Start, e.End, e.Peaks, e.Tier);

    /// <summary>Why a version no longer says what happens (empty = fresh).</summary>
    public static IReadOnlyList<GlanceReason> Reasons(string kind, NarrationVersion version, GlanceInputs now)
    {
        var told = JsonSerializer.Deserialize<List<ToldEvent>>(version.InputsJson, Json.Options) ?? [];
        var then = JsonSerializer.Deserialize<WrittenIn>(version.ContextJson, Json.Options);
        var here = Context(now.Context);
        return GlanceDiff.Compare(told, now.All.Select(Told).ToList(), now.Told.Select(Told).ToList(), GlanceTolerance.For(kind), now.From, now.To,
            // The personal glance always listens to every school.
            kind != "self" && then is not null && !then.Schools.SequenceEqual(here.Schools), then is not null && then.Profile != here.Profile);
    }

    private static string Hash(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s)))[..16];

    /// <summary>The person's age and natal points, the events with their texts and the journal. No name, birth date or place.</summary>
    private static object Payload(GlanceInputs g) => new
    {
        subject = g.Label,
        person = new
        {
            ageYears = Math.Round((g.From - g.Context.Profile.BirthUtc).TotalDays / 365.25, 1),
            natal = g.Context.Natal.Points.Select(p => new { p.Id, p.Position, p.House }),
        },
        alreadyTold = g.Already,
        events = g.Told.Select(e => new
        {
            id = e.Key, e.Family, school = e.School, e.Title, rule = e.Name, background = e.Why, e.Start, e.End, e.Peaks,
            passes = e.Peaks.Count, e.ValenceLabel, e.Zones, frequency = e.Frequency?.Label,
        }),
        journal = g.Journal,
        portrait = g.Extra,
    };

    /// <summary>
    /// The answer with only the citations that were given and the paragraphs that keep at least one; null when it is not
    /// usable (not JSON, no headline, or no paragraph left while there was something to tell).
    /// </summary>
    public static JsonObject? Validate(string answer, IReadOnlySet<string> validIds)
    {
        var text = answer.Trim();
        if (text.StartsWith("```")) text = text.Trim('`').Replace("json\n", "", StringComparison.OrdinalIgnoreCase).Trim();
        JsonObject? root;
        try { root = JsonNode.Parse(text) as JsonObject; }
        catch (JsonException) { return null; }
        var headline = root?["headline"]?.ToString();
        if (root is null || string.IsNullOrWhiteSpace(headline)) return null;
        var kept = new JsonArray();
        foreach (var p in (root["paragraphs"] as JsonArray ?? []).OfType<JsonObject>())
        {
            var cites = (p["cites"] as JsonArray ?? []).Select(c => c?.ToString() ?? "").Where(validIds.Contains).Distinct().ToList();
            if (cites.Count == 0 && validIds.Count > 0) continue;
            var title = p["title"]?.ToString();
            kept.Add(new JsonObject
            {
                ["title"] = string.IsNullOrWhiteSpace(title) ? null : title,
                ["items"] = new JsonArray((p["items"] as JsonArray ?? []).Select(i => (JsonNode)(i?.ToString() ?? "")).ToArray()),
                ["text"] = p["text"]?.ToString() ?? "",
                ["cites"] = new JsonArray(cites.Select(c => (JsonNode)c).ToArray()),
            });
        }
        if (kept.Count == 0 && validIds.Count > 0) return null;
        return new JsonObject
        {
            ["headline"] = headline,
            ["paragraphs"] = kept,
            ["journal"] = new JsonArray((root["journal"] as JsonArray ?? []).Select(j => (JsonNode)(j?.ToString() ?? "")).ToArray()),
        };
    }

    /// <summary>The most telling events of a window: rare facts, slow transits, heavy readings first.</summary>
    public static IReadOnlyList<EventView> Pick(IEnumerable<EventView> events, int max = 14) =>
        events.OrderByDescending(e => e.Frequency?.Once == true ? 3 : 0)
            .ThenByDescending(e => e.Family == EventFamilies.Fact ? 1 : 0)
            .ThenByDescending(e => e.Weight + (e.Peaks.Count > 1 ? 0.5 : 0) + (e.End - e.Start).TotalDays / 60)
            .DistinctBy(e => e.Key)
            .Take(max)
            .ToList();
}

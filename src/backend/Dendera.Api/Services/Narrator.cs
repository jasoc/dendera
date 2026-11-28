using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>Narrator settings as the UI sees them: the key is write-only.</summary>
public sealed record NarratorSettingsView(string? Endpoint, string? Model, bool HasKey, int WindowDays, int MonthlyCap, int CallsThisMonth, bool Enabled);

public sealed record NarratorSettingsInput(string? Endpoint, string? Model, string? ApiKey, bool? ClearKey, int? WindowDays, int? MonthlyCap);

public sealed record NarratorModel(string Id, string Name);

public sealed record NarrationParagraph(string Text, IReadOnlyList<string> Cites);

public sealed record NarrationView(
    string Kind, string Subject, string Language, string Model, DateTimeOffset CreatedAt, bool Stale,
    string Headline, IReadOnlyList<NarrationParagraph> Paragraphs, IReadOnlyList<string> Journal);

/// <summary>
/// The LLM narrator. Any OpenAI-compatible chat-completions endpoint (OpenRouter, a local server…), configured by the
/// user: there is no default endpoint, model or key. The key is encrypted with ASP.NET Data Protection and never sent
/// back. Dendera computes every number; the model only writes words and cites the event ids it was given, and the
/// paragraphs citing anything else are dropped.
/// </summary>
public sealed class NarratorService(
    DenderaDb db, IDataProtectionProvider protection, IHttpClientFactory http, TimeProvider clock, ContentStore content,
    ILogger<NarratorService> log)
{
    private const string KeyEndpoint = "narrator.endpoint", KeyModel = "narrator.model", KeySecret = "narrator.key",
        KeyWindow = "narrator.window", KeyCap = "narrator.cap", KeyMonth = "narrator.month", KeyCalls = "narrator.calls";
    public const string HttpClient = "narrator";
    private readonly IDataProtector _protector = protection.CreateProtector("Dendera.Narrator.Key");

    private async Task<Dictionary<string, string>> AllAsync(CancellationToken ct) =>
        await db.Settings.Where(s => s.Key.StartsWith("narrator.")).ToDictionaryAsync(s => s.Key, s => s.Value, ct);

    public async Task<NarratorSettingsView> SettingsAsync(CancellationToken ct)
    {
        var s = await AllAsync(ct);
        var month = clock.GetUtcNow().ToString("yyyy-MM");
        var calls = s.GetValueOrDefault(KeyMonth) == month && int.TryParse(s.GetValueOrDefault(KeyCalls), out var c) ? c : 0;
        var endpoint = s.GetValueOrDefault(KeyEndpoint);
        var model = s.GetValueOrDefault(KeyModel);
        var hasKey = s.ContainsKey(KeySecret);
        return new NarratorSettingsView(endpoint, model, hasKey,
            int.TryParse(s.GetValueOrDefault(KeyWindow), out var w) ? w : 3,
            int.TryParse(s.GetValueOrDefault(KeyCap), out var cap) ? cap : 300,
            calls, !string.IsNullOrWhiteSpace(endpoint) && !string.IsNullOrWhiteSpace(model) && hasKey);
    }

    public async Task<NarratorSettingsView> SaveAsync(NarratorSettingsInput input, CancellationToken ct)
    {
        async Task Set(string key, string? value)
        {
            var row = await db.Settings.FindAsync([key], ct);
            if (value is null)
            {
                if (row is not null) db.Settings.Remove(row);
                return;
            }
            if (row is null) db.Settings.Add(new AppSetting { Key = key, Value = value });
            else row.Value = value;
        }
        if (input.Endpoint is not null) await Set(KeyEndpoint, string.IsNullOrWhiteSpace(input.Endpoint) ? null : input.Endpoint.Trim().TrimEnd('/'));
        if (input.Model is not null) await Set(KeyModel, string.IsNullOrWhiteSpace(input.Model) ? null : input.Model.Trim());
        if (!string.IsNullOrWhiteSpace(input.ApiKey)) await Set(KeySecret, _protector.Protect(input.ApiKey.Trim()));
        if (input.ClearKey == true) await Set(KeySecret, null);
        if (input.WindowDays is { } w) await Set(KeyWindow, Math.Clamp(w, 1, 14).ToString());
        if (input.MonthlyCap is { } cap) await Set(KeyCap, Math.Clamp(cap, 1, 100_000).ToString());
        await db.SaveChangesAsync(ct);
        return await SettingsAsync(ct);
    }

    public async Task<NarrationView?> CachedAsync(int profileId, string kind, string subject, string lang, string? payloadHash, CancellationToken ct)
    {
        var n = await db.Narrations.SingleOrDefaultAsync(x =>
            x.ProfileId == profileId && x.Kind == kind && x.Subject == subject && x.Language == lang, ct);
        return n is null ? null : View(n, payloadHash is not null && n.PayloadHash != payloadHash);
    }

    /// <summary>Writes (or returns the cached) narration for a payload. Throws <see cref="NarratorException"/> when off.</summary>
    public async Task<NarrationView> NarrateAsync(
        int profileId, string kind, string subject, string lang, object payload, IReadOnlySet<string> validIds, bool force, CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(payload, Json.Options);
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(json)))[..32];
        var cached = await db.Narrations.SingleOrDefaultAsync(x =>
            x.ProfileId == profileId && x.Kind == kind && x.Subject == subject && x.Language == lang, ct);
        if (cached is not null && cached.PayloadHash == hash && !force) return View(cached, false);

        var l = content.For(lang);
        var settings = await SettingsAsync(ct);
        if (!settings.Enabled) throw new NarratorException(l.T("error.narratorOff"));
        if (settings.CallsThisMonth >= settings.MonthlyCap) throw new NarratorException(l.T("error.narratorCap", ("cap", settings.MonthlyCap)));

        var s = await AllAsync(ct);
        var key = _protector.Unprotect(s[KeySecret]);
        var system = Prompt(lang, "system");
        var user = Prompt(lang, kind).Replace("{payload}", json).Replace("{date}", subject);
        var answer = await CallAsync(settings.Endpoint!, settings.Model!, key, system, user, l, ct);
        var clean = Validate(answer, validIds);

        await CountCallAsync(ct);
        if (cached is null)
        {
            cached = new Narration { ProfileId = profileId, Kind = kind, Subject = subject, Language = lang };
            db.Narrations.Add(cached);
        }
        cached.PayloadHash = hash;
        cached.Model = settings.Model!;
        cached.Json = clean.ToJsonString();
        cached.CreatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return View(cached, false);
    }

    private async Task CountCallAsync(CancellationToken ct)
    {
        var month = clock.GetUtcNow().ToString("yyyy-MM");
        var monthRow = await db.Settings.FindAsync([KeyMonth], ct);
        var callsRow = await db.Settings.FindAsync([KeyCalls], ct);
        if (monthRow?.Value != month)
        {
            if (monthRow is null) db.Settings.Add(monthRow = new AppSetting { Key = KeyMonth });
            monthRow.Value = month;
            if (callsRow is null) db.Settings.Add(callsRow = new AppSetting { Key = KeyCalls });
            callsRow.Value = "0";
        }
        callsRow ??= db.Settings.Add(new AppSetting { Key = KeyCalls, Value = "0" }).Entity;
        callsRow.Value = (int.Parse(callsRow.Value) + 1).ToString();
    }

    private static string Prompt(string lang, string name)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "prompts", Locales.Resolve(lang), $"{name}.md");
        return File.ReadAllText(path);
    }

    private async Task<string> CallAsync(string endpoint, string model, string key, string system, string user, Localizer l, CancellationToken ct)
    {
        var client = http.CreateClient(HttpClient);
        using var req = new HttpRequestMessage(HttpMethod.Post, $"{endpoint}/chat/completions");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        req.Content = JsonContent.Create(new
        {
            model,
            // No temperature: recent models (e.g. Claude Opus 5.5) reject sampling parameters.
            response_format = new { type = "json_object" },
            messages = new object[]
            {
                new { role = "system", content = system },
                new { role = "user", content = user },
            },
        });
        try
        {
            using var res = await client.SendAsync(req, ct);
            var body = await res.Content.ReadAsStringAsync(ct);
            if (!res.IsSuccessStatusCode)
                throw new NarratorException(l.T("error.narratorFailed", ("reason", $"HTTP {(int)res.StatusCode} — {ProviderMessage(body)}")));
            var root = JsonNode.Parse(body);
            return root?["choices"]?[0]?["message"]?["content"]?.GetValue<string>()
                ?? throw new NarratorException(l.T("error.narratorFailed", ("reason", "risposta vuota")));
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            log.LogWarning(ex, "Narrator call failed");
            throw new NarratorException(l.T("error.narratorFailed", ("reason", ex.Message)));
        }
    }

    /// <summary>The provider's own error message ({"error":{"message":…}}), or the start of the body.</summary>
    private static string ProviderMessage(string body)
    {
        try
        {
            var msg = JsonNode.Parse(body)?["error"]?["message"]?.ToString();
            if (!string.IsNullOrWhiteSpace(msg)) return msg.Length > 300 ? msg[..300] + "…" : msg;
        }
        catch (JsonException) { }
        return body.Length > 200 ? body[..200] + "…" : body;
    }

    /// <summary>The models the configured endpoint offers (GET {endpoint}/models, OpenAI-compatible), for the picker.</summary>
    public async Task<IReadOnlyList<NarratorModel>> ModelsAsync(string? endpointOverride, CancellationToken ct)
    {
        var s = await AllAsync(ct);
        var endpoint = (endpointOverride ?? s.GetValueOrDefault(KeyEndpoint))?.Trim().TrimEnd('/');
        if (string.IsNullOrWhiteSpace(endpoint)) return [];
        using var req = new HttpRequestMessage(HttpMethod.Get, $"{endpoint}/models");
        if (s.TryGetValue(KeySecret, out var secret))
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _protector.Unprotect(secret));
        try
        {
            using var res = await http.CreateClient(HttpClient).SendAsync(req, ct);
            if (!res.IsSuccessStatusCode) return [];
            var data = JsonNode.Parse(await res.Content.ReadAsStringAsync(ct))?["data"] as JsonArray ?? [];
            return data.OfType<JsonObject>()
                .Select(m => new NarratorModel(m["id"]?.ToString() ?? "", m["name"]?.ToString() ?? m["id"]?.ToString() ?? ""))
                .Where(m => m.Id.Length > 0)
                .OrderBy(m => m.Name, StringComparer.OrdinalIgnoreCase)
                .ToList();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            log.LogInformation(ex, "Model list unavailable");
            return [];
        }
    }

    /// <summary>Keeps only paragraphs whose citations are all ids of the payload (and at least one).</summary>
    public static JsonObject Validate(string answer, IReadOnlySet<string> validIds)
    {
        var text = answer.Trim();
        if (text.StartsWith("```")) text = text.Trim('`').Replace("json\n", "", StringComparison.OrdinalIgnoreCase).Trim();
        JsonObject root;
        try { root = JsonNode.Parse(text) as JsonObject ?? []; }
        catch (JsonException) { root = new JsonObject { ["headline"] = "", ["paragraphs"] = new JsonArray() }; }
        var kept = new JsonArray();
        foreach (var p in (root["paragraphs"] as JsonArray ?? []).OfType<JsonObject>())
        {
            var cites = (p["cites"] as JsonArray ?? []).Select(c => c?.ToString() ?? "").Where(c => c.Length > 0).ToList();
            if (cites.Count == 0 || cites.Any(c => !validIds.Contains(c))) continue;
            kept.Add(new JsonObject
            {
                ["text"] = p["text"]?.ToString() ?? "",
                ["cites"] = new JsonArray(cites.Select(c => (JsonNode)c).ToArray()),
            });
        }
        return new JsonObject
        {
            ["headline"] = root["headline"]?.ToString() ?? "",
            ["paragraphs"] = kept,
            ["journal"] = new JsonArray((root["journal"] as JsonArray ?? []).Select(j => (JsonNode)(j?.ToString() ?? "")).ToArray()),
        };
    }

    private static NarrationView View(Narration n, bool stale)
    {
        var root = JsonNode.Parse(n.Json) as JsonObject ?? [];
        return new NarrationView(n.Kind, n.Subject, n.Language, n.Model, n.CreatedAt, stale,
            root["headline"]?.ToString() ?? "",
            (root["paragraphs"] as JsonArray ?? []).OfType<JsonObject>().Select(p => new NarrationParagraph(
                p["text"]?.ToString() ?? "", (p["cites"] as JsonArray ?? []).Select(c => c!.ToString()).ToList())).ToList(),
            (root["journal"] as JsonArray ?? []).Select(j => j!.ToString()).ToList());
    }

    /// <summary>
    /// The payload of a narration: the events (facts and readings) with their texts and numbers, the person's age and
    /// natal points, and the recent journal. No name, birth date or place.
    /// </summary>
    public static object Payload(string subject, IReadOnlyList<EventView> events, ProfileContext ctx, DateTimeOffset at,
        IReadOnlyList<object> journal) => new
    {
        subject,
        person = new
        {
            ageYears = Math.Round((at - ctx.Profile.BirthUtc).TotalDays / 365.25, 1),
            natal = ctx.Natal.Points.Select(p => new { p.Id, p.Position, p.House }),
        },
        events = events.Select(e => new
        {
            e.Id, e.Family, school = e.School, e.Title, rule = e.Name, background = e.Why, e.Start, e.End, e.Peaks,
            passes = e.Peaks.Count, e.ValenceLabel, e.Zones, frequency = e.Frequency?.Label,
        }),
        journal,
    };

    /// <summary>The most telling events of a window, for the payload: rare facts, slow transits, heavy readings first.</summary>
    public static IReadOnlyList<EventView> Pick(IEnumerable<EventView> events, int max = 14) =>
        events.OrderByDescending(e => e.Frequency?.Once == true ? 3 : 0)
            .ThenByDescending(e => e.Family == EventFamilies.Fact ? 1 : 0)
            .ThenByDescending(e => e.Weight + (e.Peaks.Count > 1 ? 0.5 : 0) + (e.End - e.Start).TotalDays / 60)
            .Take(max)
            .ToList();
}

public sealed class NarratorException(string message) : Exception(message);

/// <summary>Fills the automatic window (a few days around today) once an hour when the narrator is configured.</summary>
public sealed class NarratorScheduler(IServiceProvider services, TimeProvider clock, ILogger<NarratorScheduler> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken); }
        catch (OperationCanceledException) { return; }
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = services.CreateScope();
                var narrator = scope.ServiceProvider.GetRequiredService<NarratorService>();
                var settings = await narrator.SettingsAsync(stoppingToken);
                if (settings.Enabled)
                {
                    var glances = scope.ServiceProvider.GetRequiredService<GlanceService>();
                    var db = scope.ServiceProvider.GetRequiredService<DenderaDb>();
                    foreach (var p in await db.Profiles.ToListAsync(stoppingToken))
                    {
                        var today = DateOnly.FromDateTime(clock.GetUtcNow().ToOffset(TimeZones.OffsetAt(p.CurrentTimeZone, clock.GetUtcNow())).DateTime);
                        for (var d = -1; d < settings.WindowDays - 1; d++)
                        {
                            try { await glances.GlanceAsync(p, today.AddDays(d), p.Language, force: false, stoppingToken); }
                            catch (NarratorException ex) { log.LogInformation("Narrator skipped: {Reason}", ex.Message); break; }
                        }
                        // The cards of the strongest long stories, once each.
                        var themeService = scope.ServiceProvider.GetRequiredService<ThemeService>();
                        try
                        {
                            foreach (var t in (await themeService.ThemesAsync(p, clock.GetUtcNow(), p.Language, stoppingToken)).Take(ThemeService.AutoCards))
                                if (t.Narration is null) await themeService.WriteAsync(p, t, p.Language, false, stoppingToken);
                        }
                        catch (NarratorException ex) { log.LogInformation("Narrator skipped: {Reason}", ex.Message); }
                        // The week (this one, and the next from Sunday): cached, so this calls the model once per week.
                        var monday = GlanceService.MondayOf(today.DayOfWeek == DayOfWeek.Sunday ? today.AddDays(1) : today);
                        try { await glances.WeekAsync(p, monday, p.Language, force: false, stoppingToken); }
                        catch (NarratorException ex) { log.LogInformation("Narrator skipped: {Reason}", ex.Message); }
                    }
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "Narrator scheduler failed");
            }
            try { await Task.Delay(TimeSpan.FromHours(1), stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}

/// <summary>Builds the glance of a day: the day's events through the narrator.</summary>
public sealed class GlanceService(
    DenderaDb db, ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies, ContentStore content,
    NarratorService narrator, ThemeService themes)
{
    public async Task<(object Payload, IReadOnlySet<string> Ids, ProfileContext Ctx, DateTimeOffset At)> PayloadAsync(
        Profile p, DateOnly date, string lang, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        var offset = ctx.CurrentOffset(new DateTimeOffset(date.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero));
        var from = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), offset);
        var to = from.AddDays(1);
        var result = await timeline.ComputeAsync(ctx, from, to, TimeSpan.FromHours(1), ct);
        var views = new ViewBuilder(content.For(lang), content.Book, await frequencies.GetAsync(ctx));
        // The long stories have their own cards: the day's glance leaves them out.
        var told = (await themes.ThemesAsync(p, from.AddHours(12), lang, ct)).SelectMany(t => t.Members).Select(m => m.RuleKey + "|" + m.Subjects.GetValueOrDefault("natalPoint") + "|" + m.Subjects.GetValueOrDefault("transitBody") + m.Subjects.GetValueOrDefault("body")).ToHashSet();
        var picked = NarratorService.Pick(result.Events.Select(views.Event)
            .Where(e => e.Tier >= Hierarchy.Days && !told.Contains(e.RuleKey + "|" + e.Subjects.GetValueOrDefault("natalPoint") + "|" + e.Subjects.GetValueOrDefault("transitBody") + e.Subjects.GetValueOrDefault("body"))));
        var journal = (await db.Journal.Where(j => j.ProfileId == p.Id && j.Date <= date && j.Date > date.AddDays(-7))
                .OrderBy(j => j.Date).ToListAsync(ct))
            .Select(j => (object)new { j.Date, j.Energy, j.Mood, j.Sleep, j.Focus, j.Stress, j.Gut, j.Head, j.Body, j.Notes }).ToList();
        return (NarratorService.Payload(date.ToString("yyyy-MM-dd"), picked, ctx, from.AddHours(12), journal),
            picked.Select(e => e.Id).ToHashSet(), ctx, from);
    }

    /// <summary>The week starting on <paramref name="monday"/>: the most telling events of the seven days.</summary>
    public async Task<NarrationView> WeekAsync(Profile p, DateOnly monday, string lang, bool force, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        var offset = ctx.CurrentOffset(new DateTimeOffset(monday.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero));
        var from = new DateTimeOffset(monday.ToDateTime(TimeOnly.MinValue), offset);
        var result = await timeline.ComputeAsync(ctx, from, from.AddDays(7), TimeSpan.FromHours(3), ct);
        var views = new ViewBuilder(content.For(lang), content.Book, await frequencies.GetAsync(ctx));
        var picked = NarratorService.Pick(result.Events.Select(views.Event));
        var payload = NarratorService.Payload(monday.ToString("yyyy-MM-dd"), picked, ctx, from.AddDays(3), []);
        return await narrator.NarrateAsync(p.Id, "week", monday.ToString("yyyy-MM-dd"), Locales.Resolve(lang), payload,
            picked.Select(e => e.Id).ToHashSet(), force, ct);
    }

    public static DateOnly MondayOf(DateOnly d) => d.AddDays(-(((int)d.DayOfWeek + 6) % 7));

    public async Task<NarrationView> GlanceAsync(Profile p, DateOnly date, string lang, bool force, CancellationToken ct)
    {
        var (payload, ids, _, _) = await PayloadAsync(p, date, lang, ct);
        return await narrator.NarrateAsync(p.Id, "glance", date.ToString("yyyy-MM-dd"), Locales.Resolve(lang), payload, ids, force, ct);
    }
}

public static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.AllowNamedFloatingPointLiterals,
    };
}

/// <summary>A theme with what the UI and the narrator need: members as views, a plain title, its card if written.</summary>
public sealed record ThemeView(string Id, string Title, DateTimeOffset Start, DateTimeOffset End, double Score,
    IReadOnlyList<EventView> Members, NarrationView? Narration);

/// <summary>The long stories around an instant (deterministic <see cref="Themes"/>) and their narrator cards.</summary>
public sealed class ThemeService(
    ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies, ContentStore content, NarratorService narrator,
    ViewCache cache)
{
    /// <summary>Cards the scheduler writes by itself: the strongest themes.</summary>
    public const int AutoCards = 3;

    public async Task<IReadOnlyList<ThemeView>> ThemesAsync(Profile p, DateTimeOffset at, string lang, CancellationToken ct)
    {
        // The themes of a day are kept for 12 hours; their cards are read fresh every time.
        var ctx0 = factory.Create(p);
        var list = await cache.GetOrAddAsync($"themes:{p.Id}:{ctx0.ScanKey}:{p.Schools}:{lang}:{at:yyyyMMdd}", TimeSpan.FromHours(12),
            () => ComputeAsync(p, at, lang, ct), ct);
        var result = new List<ThemeView>();
        foreach (var t in list) result.Add(t with { Narration = await narrator.CachedAsync(p.Id, "theme", t.Id, Locales.Resolve(lang), null, ct) });
        return result;
    }

    private async Task<List<ThemeView>> ComputeAsync(Profile p, DateTimeOffset at, string lang, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        var result = await timeline.ComputeAsync(ctx, at.AddDays(-120), at.AddDays(240), TimeSpan.FromHours(12), ct);
        var views = new ViewBuilder(content.For(lang), content.Book, await frequencies.GetAsync(ctx));
        var byId = result.Events.ToDictionary(e => e.Id, views.Event);
        var themes = Themes.Build(result.Events.Select(e => (e, byId[e.Id].Tier, byId[e.Id].Score)), 6)
            .Where(t => t.Start <= at.AddDays(60) && t.End >= at.AddDays(-7))
            .ToList();
        var list = new List<ThemeView>();
        foreach (var t in themes)
        {
            var members = t.Members.Select(e => byId[e.Id]).ToList();
            list.Add(new ThemeView(t.Id, string.Join(" · ", members.Take(2).Select(m => m.Title)), t.Start, t.End, t.Score, members, null));
        }
        return list;
    }

    /// <summary>Writes a theme's card (once; again only when forced): the span and the members are the whole payload.</summary>
    public async Task<NarrationView> WriteAsync(Profile p, ThemeView t, string lang, bool force, CancellationToken ct)
    {
        if (!force && t.Narration is { } done) return done;
        var ctx = factory.Create(p);
        var span = $"{t.Start:yyyy-MM-dd} → {t.End:yyyy-MM-dd}";
        var payload = NarratorService.Payload(span, t.Members.Take(10).ToList(), ctx, t.Start, []);
        return await narrator.NarrateAsync(p.Id, "theme", t.Id, Locales.Resolve(lang), payload, t.Members.Select(m => m.Id).ToHashSet(), true, ct);
    }
}

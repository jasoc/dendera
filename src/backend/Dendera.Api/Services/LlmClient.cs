using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Dendera.Api.Data;
using Dendera.Core.I18n;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>Narrator settings as the UI sees them: the key is write-only.</summary>
public sealed record NarratorSettingsView(string? Endpoint, string? Model, bool HasKey, int WindowDays, int MonthlyCap, int CallsThisMonth, bool Enabled);

public sealed record NarratorSettingsInput(string? Endpoint, string? Model, string? ApiKey, bool? ClearKey, int? WindowDays, int? MonthlyCap);

public sealed record NarratorModel(string Id, string Name);

/// <summary>
/// The LLM behind the narrator and the journal reader. Any OpenAI-compatible chat-completions endpoint (OpenRouter, a local server…), configured by the
/// user: there is no default endpoint, model or key. The key is encrypted with ASP.NET Data Protection and never sent
/// back. Dendera computes every number; the model only writes words and cites the event ids it was given, and the
/// paragraphs citing anything else are dropped.
/// </summary>
public sealed class LlmClient(
    DenderaDb db, IDataProtectionProvider protection, IHttpClientFactory http, TimeProvider clock, ContentStore content,
    ILogger<LlmClient> log)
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

    /// <summary>One answer from the model. Throws <see cref="NarratorException"/> when it is off, over the cap or failing.</summary>
    public async Task<(string Answer, string Model)> AskAsync(string system, string user, string lang, CancellationToken ct)
    {
        var l = content.For(lang);
        var settings = await SettingsAsync(ct);
        if (!settings.Enabled) throw new NarratorException(l.T("error.narratorOff"));
        if (settings.CallsThisMonth >= settings.MonthlyCap) throw new NarratorException(l.T("error.narratorCap", ("cap", settings.MonthlyCap)));
        var key = _protector.Unprotect((await AllAsync(ct))[KeySecret]);
        var answer = await CallAsync(settings.Endpoint!, settings.Model!, key, system, user, l, ct);
        await CountCallAsync(ct);
        return (answer, settings.Model!);
    }

    /// <summary>A prompt file of the language.</summary>
    public static string Prompt(string lang, string name) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "prompts", Locales.Resolve(lang), $"{name}.md"));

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
        await db.SaveChangesAsync(ct);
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
                ?? throw new NarratorException(l.T("error.narratorFailed", ("reason", l.T("error.narratorEmpty"))));
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException && !ct.IsCancellationRequested)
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
}

public sealed class NarratorException(string message) : Exception(message);

public static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.AllowNamedFloatingPointLiterals,
    };
}

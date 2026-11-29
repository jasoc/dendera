using System.Globalization;
using System.Text.Json.Nodes;
using Dendera.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>
/// Every request to the model, exactly as sent and answered, for the debug page. Only with <c>Dendera:LlmLog</c> (development):
/// the bodies hold the person's data. The API key is a header and is never recorded. Rows are written in their own scope, at
/// the start and at the end, so a request on its way is visible and a cancelled one is not lost.
/// </summary>
public sealed class LlmLog(IServiceScopeFactory scopes, IConfiguration config, TimeProvider clock, ILogger<LlmLog> log)
{
    public const string Running = "running", Done = "done", Failed = "failed", Cancelled = "cancelled", Interrupted = "interrupted";
    private readonly System.Collections.Concurrent.ConcurrentDictionary<long, System.Text.StringBuilder> _arriving = new();
    private bool On => config.GetValue("Dendera:LlmLog", false);

    public async Task<long?> StartAsync(string purpose, string endpoint, string model, string request)
    {
        if (!On) return null;
        long? id = null;
        await Safely(async db =>
        {
            var row = new LlmCall { Purpose = purpose, Endpoint = endpoint, Model = model, Request = request, Status = Running, StartedAt = clock.GetUtcNow() };
            db.LlmCalls.Add(row);
            await db.SaveChangesAsync();
            id = row.Id;
        });
        return id;
    }

    /// <summary>A piece of the answer on its way.</summary>
    public void Piece(long? id, string piece)
    {
        if (id is null) return;
        var text = _arriving.GetOrAdd(id.Value, _ => new System.Text.StringBuilder());
        lock (text) text.Append(piece);
    }

    /// <summary>What has arrived so far of a request on its way.</summary>
    public string? Arrived(long id)
    {
        if (!_arriving.TryGetValue(id, out var text)) return null;
        lock (text) return text.ToString();
    }

    public async Task FinishAsync(long? id, string status, int? http, string? response, string? error)
    {
        if (id is null) return;
        _arriving.TryRemove(id.Value, out _);
        await Safely(async db =>
        {
            if (await db.LlmCalls.FindAsync(id.Value) is not { } row) return;
            (row.Status, row.Http, row.Response, row.Error, row.EndedAt) = (status, http, response, error, clock.GetUtcNow());
            (row.PromptTokens, row.CompletionTokens, row.Cost) = Usage(response);
            await db.SaveChangesAsync();
        });
    }

    /// <summary>Tokens and cost as the provider reports them (OpenRouter gives the cost in dollars; others give none: then it is unknown).</summary>
    public static (int? Prompt, int? Completion, double? Cost) Usage(string? response)
    {
        try
        {
            if (JsonNode.Parse(response ?? "") is not JsonObject root || root["usage"] is not JsonObject u) return default;
            double? Number(string k) => u[k] is JsonValue v && double.TryParse(v.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? d : null;
            return ((int?)Number("prompt_tokens"), (int?)Number("completion_tokens"), Number("cost"));
        }
        catch (System.Text.Json.JsonException) { return default; }
    }

    /// <summary>Requests left open by a process that died.</summary>
    public Task CloseOrphansAsync() => Safely(db => db.LlmCalls.Where(c => c.Status == Running).ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, Interrupted)));

    /// <summary>The log must never break a request.</summary>
    private async Task Safely(Func<DenderaDb, Task> write)
    {
        try
        {
            using var scope = scopes.CreateScope();
            await write(scope.ServiceProvider.GetRequiredService<DenderaDb>());
        }
        catch (Exception ex) { log.LogWarning(ex, "AI request not logged"); }
    }
}

public static class LlmLogEndpoints
{
    private const int Page = 200;

    /// <summary>Development only. The list without the bodies, then one request whole.</summary>
    public static void MapLlmLog(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/dev/llm", async (DenderaDb db, CancellationToken ct) => Results.Ok(new
        {
            total = await db.LlmCalls.CountAsync(ct),
            cost = await db.LlmCalls.SumAsync(c => c.Cost ?? 0, ct),
            unpriced = await db.LlmCalls.CountAsync(c => c.Cost == null && c.Status == LlmLog.Done, ct),
            items = await db.LlmCalls.OrderByDescending(c => c.Id).Take(Page).Select(c => new
            {
                c.Id, c.Purpose, c.Model, c.Endpoint, c.Status, c.Http, c.Error, c.StartedAt, c.EndedAt, c.PromptTokens, c.CompletionTokens, c.Cost,
                requestChars = c.Request.Length, responseChars = c.Response == null ? 0 : c.Response.Length,
            }).ToListAsync(ct),
        }));
        app.MapGet("/api/dev/llm/{id:long}", async (long id, DenderaDb db, LlmLog calls, CancellationToken ct) =>
            await db.LlmCalls.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct) is { } row ? Results.Ok(new { row.Request, row.Response, partial = calls.Arrived(id) }) : Results.NotFound());
    }
}

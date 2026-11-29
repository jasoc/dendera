using System.Globalization;
using System.Text.Json;
using Dendera.Api.Data;
using Dendera.Core.Signals;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>
/// Store-first wrapper for feeds with an archive (Open-Meteo weather and air, GFZ Kp): a day older than
/// <see cref="LiveDays"/> is final, so it is fetched once, kept in SQLite (<c>Samples</c> + <c>SampleDays</c>) and served
/// from there forever after (within the retention). Recent days and the forecast always come live.
/// </summary>
public sealed class ArchivedProvider(ISignalProvider inner, IServiceScopeFactory scopes, TimeProvider clock, ILogger<ArchivedProvider> log)
    : ISignalProvider
{
    public const int LiveDays = 3;
    /// <summary>Fetch at most this many missing days in one request (the archives answer long spans well).</summary>
    private const int MaxSpanDays = 120;

    public InfluenceInfo Info => inner.Info;
    public string Source => inner.Source;
    public TimeSpan SampleValidity => inner.SampleValidity;

    private string Place(SignalQuery q) => Source == "gfz" ? "" :
        string.Create(CultureInfo.InvariantCulture, $"{q.Latitude:0.00},{q.Longitude:0.00}");

    public async Task<IReadOnlyList<Signal>> GetAsync(SignalQuery query, CancellationToken ct)
    {
        var place = Place(query);
        var final = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime).AddDays(-LiveDays);
        var first = DateOnly.FromDateTime(query.From.UtcDateTime.AddHours(-SampleValidity.TotalHours));
        var lastArchived = DateOnly.FromDateTime(query.To.UtcDateTime);
        if (lastArchived >= final) lastArchived = final.AddDays(-1);

        var result = new List<Signal>();
        if (first <= lastArchived)
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<DenderaDb>();
            var known = (await db.SampleDays.Where(d => d.Source == Source && d.Place == place && d.Day >= first && d.Day <= lastArchived)
                .Select(d => d.Day).ToListAsync(ct)).ToHashSet();
            // Missing days, fetched in contiguous spans and stored with their day marks.
            for (var d = first; d <= lastArchived;)
            {
                if (known.Contains(d)) { d = d.AddDays(1); continue; }
                var end = d;
                while (end < lastArchived && !known.Contains(end.AddDays(1)) && end.DayNumber - d.DayNumber < MaxSpanDays) end = end.AddDays(1);
                try
                {
                    var from = new DateTimeOffset(d.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
                    var to = new DateTimeOffset(end.ToDateTime(new TimeOnly(23, 59)), TimeSpan.Zero);
                    var fetched = await inner.GetAsync(query with { From = from, To = to }, ct);
                    await StoreAsync(db, place, fetched, d, end, ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    log.LogWarning(ex, "Archive fetch {Source} {From}–{To} failed", Source, d, end);
                }
                d = end.AddDays(1);
            }
            result.AddRange(await LoadAsync(db, place, query.From - SampleValidity, query.To, ct));
        }
        if (query.To.UtcDateTime >= final.ToDateTime(TimeOnly.MinValue))
        {
            var liveFrom = new DateTimeOffset(final.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            if (liveFrom < query.From) liveFrom = query.From;
            result.AddRange(await inner.GetAsync(query with { From = liveFrom }, ct));
        }
        return result.DistinctBy(s => (s.Key, s.At)).OrderBy(s => s.At).ToList();
    }

    private async Task StoreAsync(DenderaDb db, string place, IReadOnlyList<Signal> signals, DateOnly from, DateOnly to, CancellationToken ct)
    {
        // A fetched span overlaps what is stored at its edges (and two requests may race): keep only new samples.
        var lo = signals.Count == 0 ? 0 : signals.Min(s => s.At).ToUnixTimeSeconds();
        var hi = signals.Count == 0 ? 0 : signals.Max(s => s.At).ToUnixTimeSeconds();
        var have = (await db.Samples.Where(x => x.Source == Source && x.Place == place && x.At >= lo && x.At <= hi)
            .Select(x => new { x.Key, x.At }).ToListAsync(ct)).Select(x => (x.Key, x.At)).ToHashSet();
        var days = (await db.SampleDays.Where(d => d.Source == Source && d.Place == place && d.Day >= from && d.Day <= to)
            .Select(d => d.Day).ToListAsync(ct)).ToHashSet();
        foreach (var s in signals.Where(s => have.Add((s.Key, s.At.ToUnixTimeSeconds()))))
            db.Samples.Add(new StoredSample
            {
                Source = Source, Place = place, Key = s.Key, Kind = s.Kind, At = s.At.ToUnixTimeSeconds(), Intensity = s.Intensity,
                Value = s.Value, Unit = s.Unit, TagsJson = JsonSerializer.Serialize(s.Tags), Label = s.Label, Detail = s.Detail,
            });
        for (var d = from; d <= to; d = d.AddDays(1))
            if (!days.Contains(d)) db.SampleDays.Add(new SampleDay { Source = Source, Place = place, Day = d, FetchedAt = clock.GetUtcNow() });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex)
        {
            // Another request stored the same span first: nothing is lost, the rows are there.
            log.LogDebug(ex, "Archive store {Source}: concurrent write", Source);
        }
        finally { db.ChangeTracker.Clear(); }
    }

    private async Task<IReadOnlyList<Signal>> LoadAsync(DenderaDb db, string place, DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        var f = from.ToUnixTimeSeconds();
        var t = to.ToUnixTimeSeconds();
        var rows = await db.Samples.AsNoTracking().Where(s => s.Source == Source && s.Place == place && s.At >= f && s.At <= t).ToListAsync(ct);
        return rows.Select(r => new Signal(
            r.Key, r.Kind, r.Source, DateTimeOffset.FromUnixTimeSeconds(r.At), r.Intensity, r.Value, r.Unit,
            JsonSerializer.Deserialize<Dictionary<string, string>>(r.TagsJson) ?? new Dictionary<string, string>(),
            r.Label, r.Detail)).ToList();
    }
}

/// <summary>JSON results of heavy computations (a year of timeline, themes, frequency tables) kept in SQLite.</summary>
public sealed class ViewCache(IServiceScopeFactory scopes, TimeProvider clock)
{
    public async Task<string?> GetAsync(string key, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DenderaDb>();
        var now = clock.GetUtcNow();
        var row = await db.Views.AsNoTracking().FirstOrDefaultAsync(v => v.Key == key, ct);
        return row is not null && row.ExpiresAt > now ? row.Json : null;
    }

    public async Task SetAsync(string key, string json, TimeSpan life, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DenderaDb>();
        var now = clock.GetUtcNow();
        var row = await db.Views.FindAsync([key], ct);
        if (row is null) db.Views.Add(row = new CachedView { Key = key });
        row.Json = json;
        row.CreatedAt = now;
        row.ExpiresAt = now + life;
        await db.SaveChangesAsync(ct);
    }

    public async Task<T> GetOrAddAsync<T>(string key, TimeSpan life, Func<Task<T>> make, CancellationToken ct)
    {
        if (await GetAsync(key, ct) is { } hit) return JsonSerializer.Deserialize<T>(hit, Json.Options)!;
        var value = await make();
        await SetAsync(key, JsonSerializer.Serialize(value, Json.Options), life, ct);
        return value;
    }
}

/// <summary>How long each kind of data is kept (days; 0 = forever), configurable in the settings.</summary>
public sealed record RetentionSettings(int SignalsDays, int NarrationsDays, int ReadingsDays, int CacheDays)
{
    public static readonly RetentionSettings Default = new(3650, 730, 1825, 30);
}

/// <summary>Reads and writes the retention, deletes what is older, and keeps the current year's views warm.</summary>
public sealed class RetentionService(IServiceProvider services, TimeProvider clock, ILogger<RetentionService> log) : BackgroundService
{
    private const string Key = "retention";

    public static async Task<RetentionSettings> ReadAsync(DenderaDb db, CancellationToken ct)
    {
        var row = await db.Settings.FindAsync([Key], ct);
        return row is null ? RetentionSettings.Default : JsonSerializer.Deserialize<RetentionSettings>(row.Value, Json.Options) ?? RetentionSettings.Default;
    }

    public static async Task WriteAsync(DenderaDb db, RetentionSettings r, CancellationToken ct)
    {
        var row = await db.Settings.FindAsync([Key], ct);
        if (row is null) db.Settings.Add(row = new AppSetting { Key = Key });
        row.Value = JsonSerializer.Serialize(r, Json.Options);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Deletes what the retention no longer keeps; returns rows removed.</summary>
    public static async Task<int> CleanAsync(DenderaDb db, DateTimeOffset now, CancellationToken ct)
    {
        var r = await ReadAsync(db, ct);
        var n = 0;
        if (r.SignalsDays > 0)
        {
            var cut = now.AddDays(-r.SignalsDays);
            var secs = cut.ToUnixTimeSeconds();
            var day = DateOnly.FromDateTime(cut.UtcDateTime);
            n += await db.Samples.Where(s => s.At < secs).ExecuteDeleteAsync(ct);
            n += await db.SampleDays.Where(s => s.Day < day).ExecuteDeleteAsync(ct);
        }
        if (r.NarrationsDays > 0)
        {
            var cut = now.AddDays(-r.NarrationsDays);
            // SQLite cannot compare DateTimeOffset in SQL: filter in memory (the table is small). Documents left without texts go too.
            var old = (await db.NarrationVersions.ToListAsync(ct)).Where(x => x.CreatedAt < cut).ToList();
            db.NarrationVersions.RemoveRange(old);
            await db.SaveChangesAsync(ct);
            var oldCalls = (await db.LlmCalls.Select(x => new { x.Id, x.StartedAt }).ToListAsync(ct)).Where(x => x.StartedAt < cut).Select(x => x.Id).ToList();
            n += await db.LlmCalls.Where(x => oldCalls.Contains(x.Id)).ExecuteDeleteAsync(ct);
            n += old.Count + await db.Narrations.Where(x => !db.NarrationVersions.Any(v => v.NarrationId == x.Id)).ExecuteDeleteAsync(ct);
        }
        if (r.ReadingsDays > 0)
        {
            var cut = now.AddDays(-r.ReadingsDays);
            var old = (await db.Readings.ToListAsync(ct)).Where(x => x.End < cut).ToList();
            db.Readings.RemoveRange(old);
            n += old.Count;
            await db.SaveChangesAsync(ct);
        }
        var cacheCut = now.AddDays(-(r.CacheDays > 0 ? r.CacheDays : 36500));
        var views = (await db.Views.ToListAsync(ct)).Where(v => v.ExpiresAt < now || v.CreatedAt < cacheCut).ToList();
        db.Views.RemoveRange(views);
        n += views.Count;
        await db.SaveChangesAsync(ct);
        return n;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromMinutes(2), stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<DenderaDb>();
                var removed = await CleanAsync(db, clock.GetUtcNow(), stoppingToken);
                if (removed > 0) log.LogInformation("Retention: {N} rows removed", removed);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "Retention cleanup failed");
            }
            try { await Task.Delay(TimeSpan.FromHours(6), stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}

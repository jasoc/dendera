using System.Collections.Concurrent;
using System.Diagnostics;
using Dendera.Core.Events;
using Dendera.Core.Signals;

namespace Dendera.Api.Services;

/// <summary>
/// "How often does this happen to me": scans the person's 90-year life on the computed influences (sky, calendars,
/// times of life) with the event engine, once per profile, in the background, and keeps the counts in memory. Until
/// the scan is done events simply have no frequency.
/// </summary>
public sealed class FrequencyService(IEnumerable<ISignalProvider> providers, ViewCache cache, ILogger<FrequencyService> log)
{
    public const int LifeYears = 90;
    public static readonly TimeSpan ScanStep = TimeSpan.FromDays(2);

    /// <summary>
    /// The influences worth a lifetime scan: the slow facts (transits, stations, ingresses, gates, times of life).
    /// Hourly things (planetary hours, lunar mansions) are too fast for a two-day step and use their known period.
    /// </summary>
    public static readonly IReadOnlySet<string> ScanSources = new HashSet<string> { "ephemeris", "life-times", "human-design" };

    private readonly ConcurrentDictionary<string, Task<FrequencyTable>> _scans = new();
    private readonly IReadOnlyList<ISignalProvider> _pure =
        providers.Where(p => p.SampleValidity == TimeSpan.Zero && ScanSources.Contains(p.Source)).ToList();

    /// <summary>Years of measured weather and Kp scanned at the person's place for the climate table.</summary>
    public const int ClimateYears = 10;
    private static readonly IReadOnlySet<string> ClimateSources = new HashSet<string> { "open-meteo", "gfz" };
    private readonly ConcurrentDictionary<string, Task<FrequencyTable>> _climates = new();
    private readonly IReadOnlyList<ISignalProvider> _measured = providers.Where(p => ClimateSources.Contains(p.Source)).ToList();

    /// <summary>The table if the scans are done, otherwise what is ready (and the scans start).</summary>
    public FrequencyTable Get(ProfileContext ctx)
    {
        var task = _scans.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ScanAsync(ctx)));
        var climate = _climates.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ClimateAsync(ctx)));
        var life = task.IsCompletedSuccessfully ? task.Result : FrequencyTable.Empty;
        return climate.IsCompletedSuccessfully ? life.WithClimate(climate.Result) : life;
    }

    /// <summary>Waits for the life scan (tests and the narrator); adds the climate when it is ready.</summary>
    public async Task<FrequencyTable> GetAsync(ProfileContext ctx)
    {
        var life = await _scans.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ScanAsync(ctx)));
        var climate = _climates.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ClimateAsync(ctx)));
        return climate.IsCompletedSuccessfully ? life.WithClimate(climate.Result) : life;
    }

    /// <summary>Waits for both tables: what decides tiers and texts must not change when the climate arrives.</summary>
    public async Task<FrequencyTable> GetCompleteAsync(ProfileContext ctx)
    {
        var life = _scans.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ScanAsync(ctx)));
        var climate = _climates.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ClimateAsync(ctx)));
        return (await life).WithClimate(await climate);
    }

    /// <summary>The last <see cref="ClimateYears"/> of weather and Kp at the person's place, in 90-day chunks (archives).</summary>
    private async Task<FrequencyTable> ClimateNowAsync(ProfileContext ctx)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            var step = TimeSpan.FromHours(3);
            var end = new DateTimeOffset(DateTime.UtcNow.Date.AddDays(-3), TimeSpan.Zero);
            var start = end.AddYears(-ClimateYears);
            var session = new EventSession(ctx.Rules, ctx.Schools, step);
            var p = ctx.Profile;
            for (var chunk = start; chunk < end; chunk = chunk.AddDays(90))
            {
                var to = chunk.AddDays(90) < end ? chunk.AddDays(90) - step : end;
                var query = new SignalQuery(chunk, to, p.CurrentLatitude, p.CurrentLongitude, ctx.Natal, step);
                var samples = new List<Signal>();
                foreach (var pr in _measured) samples.AddRange(await pr.GetAsync(query, CancellationToken.None));
                foreach (var frame in samples.GroupBy(s => s.At).OrderBy(g => g.Key))
                    session.Push(frame.Key, frame.ToList());
            }
            var table = FrequencyTable.From(session.Finish(), ClimateYears);
            log.LogInformation("Climate scan for profile {Id}: {Keys} event kinds in {Ms} ms", p.Id, table.Size, sw.ElapsedMilliseconds);
            return table;
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Climate scan failed for profile {Id}", ctx.Profile.Id);
            _climates.TryRemove(ctx.ScanKey, out _);
            return FrequencyTable.Empty;
        }
    }

    public static string RulesHash(ProfileContext ctx) => Convert.ToHexString(System.Security.Cryptography.SHA1.HashData(
        System.Text.Encoding.UTF8.GetBytes(string.Join(',', ctx.Rules.Select(r => r.Key)))))[..12];

    private sealed record Stored(Dictionary<string, int> Counts, double Years);

    /// <summary>The facts of epoch and season of the whole life (with the life scan), for the chapter and the self.</summary>
    public async Task<IReadOnlyList<Event>> LifeEventsAsync(ProfileContext ctx)
    {
        await GetAsync(ctx);
        var key = LifeEventsKey(ctx);
        if (_life.TryGetValue(key, out var list)) return list;
        if (await cache.GetAsync(key, CancellationToken.None) is { } json) list = System.Text.Json.JsonSerializer.Deserialize<List<Event>>(json, Json.Options)!;
        else
        {
            // The table was kept but its events were cleaned away: scan again.
            await ScanNowAsync(ctx);
            list = _life.GetValueOrDefault(key) ?? [];
        }
        return _life[key] = list;
    }

    private static string LifeEventsKey(ProfileContext ctx) => $"freq:events2:{ctx.ScanKey}:{RulesHash(ctx)}";
    private readonly ConcurrentDictionary<string, IReadOnlyList<Event>> _life = new();

    /// <summary>A table from SQLite if it was computed before (life: years; climate: a month), else computed and stored.</summary>
    private async Task<FrequencyTable> PersistedAsync(string key, TimeSpan life, Func<Task<FrequencyTable>> compute)
    {
        if (await cache.GetAsync(key, CancellationToken.None) is { } json && System.Text.Json.JsonSerializer.Deserialize<Stored>(json, Json.Options) is { } st)
            return new FrequencyTable(st.Counts, st.Years);
        var table = await compute();
        if (table.Size > 0)
            await cache.SetAsync(key, System.Text.Json.JsonSerializer.Serialize(new Stored(table.Counts.ToDictionary(), table.Years), Json.Options), life, CancellationToken.None);
        return table;
    }

    private Task<FrequencyTable> ScanAsync(ProfileContext ctx) =>
        PersistedAsync($"freq:life2:{ctx.ScanKey}:{RulesHash(ctx)}", TimeSpan.FromDays(3650), () => ScanNowAsync(ctx));

    private Task<FrequencyTable> ClimateAsync(ProfileContext ctx) =>
        PersistedAsync($"freq:climate:{ctx.ScanKey}:{RulesHash(ctx)}:{DateTime.UtcNow:yyyyMM}", TimeSpan.FromDays(40), () => ClimateNowAsync(ctx));

    private async Task<FrequencyTable> ScanNowAsync(ProfileContext ctx)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            var birth = ctx.Profile.BirthUtc;
            var end = birth.AddYears(LifeYears);
            var session = new EventSession(ctx.Rules, ctx.Schools, ScanStep);
            var p = ctx.Profile;
            for (var chunk = birth; chunk < end; chunk = chunk.AddDays(365))
            {
                var to = chunk.AddDays(365) < end ? chunk.AddDays(365) - ScanStep : end;
                var query = new SignalQuery(chunk, to, p.CurrentLatitude, p.CurrentLongitude, ctx.Natal, ScanStep);
                var samples = new List<Signal>();
                foreach (var pr in _pure) samples.AddRange(await pr.GetAsync(query, CancellationToken.None));
                foreach (var frame in samples.GroupBy(s => s.At).OrderBy(g => g.Key))
                    session.Push(frame.Key, frame.ToList());
            }
            var events = session.Finish();
            var table = FrequencyTable.From(events, LifeYears);
            var rules = ctx.Rules.DistinctBy(r => r.Key).ToDictionary(r => r.Key);
            var big = events.Where(e => e.Family == EventFamilies.Fact && Hierarchy.Rank(e, table.Of(e, rules.GetValueOrDefault(e.RuleKey))).Tier <= Hierarchy.Season).ToList();
            _life[LifeEventsKey(ctx)] = big;
            await cache.SetAsync(LifeEventsKey(ctx), System.Text.Json.JsonSerializer.Serialize(big, Json.Options), TimeSpan.FromDays(3650), CancellationToken.None);
            log.LogInformation("Frequency scan for profile {Id}: {Keys} event kinds in {Ms} ms", p.Id, table.Size, sw.ElapsedMilliseconds);
            return table;
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Frequency scan failed for profile {Id}", ctx.Profile.Id);
            _scans.TryRemove(ctx.ScanKey, out _);
            return FrequencyTable.Empty;
        }
    }
}

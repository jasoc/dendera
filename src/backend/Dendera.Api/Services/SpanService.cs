using System.Collections.Concurrent;
using System.Text.Json;
using Dendera.Core.Events;
using Dendera.Core.Signals;

namespace Dendera.Api.Services;

/// <summary>
/// The long events around a month (−400 d … +431 d, a frame every 12 hours), so a short window knows where an event
/// really starts and ends. One pass per month and person, kept for 30 days.
/// </summary>
public sealed class SpanService(IEnumerable<ISignalProvider> providers, ViewCache cache)
{
    public static readonly TimeSpan Step = TimeSpan.FromHours(12);
    private static readonly TimeSpan Shortest = TimeSpan.FromDays(2);
    private readonly IReadOnlyList<ISignalProvider> _pure =
        providers.Where(p => p.SampleValidity == TimeSpan.Zero && FrequencyService.ScanSources.Contains(p.Source)).ToList();
    private readonly ConcurrentDictionary<string, Task<IReadOnlyList<Event>>> _memory = new();

    public async Task<IReadOnlyList<Event>> GetAsync(ProfileContext ctx, DateTimeOffset at)
    {
        var u = at.UtcDateTime;
        var month = new DateTimeOffset(u.Year, u.Month, 1, 0, 0, 0, TimeSpan.Zero);
        var key = $"spans2:{ctx.ScanKey}:{FrequencyService.RulesHash(ctx)}:{month:yyyyMM}";
        if (_memory.Count > 24) _memory.Clear();
        var task = _memory.GetOrAdd(key, _ => Task.Run(() => LoadAsync(key, ctx, month)));
        try { return await task; }
        catch { _memory.TryRemove(key, out _); throw; }
    }

    private async Task<IReadOnlyList<Event>> LoadAsync(string key, ProfileContext ctx, DateTimeOffset month)
    {
        if (await cache.GetAsync(key, CancellationToken.None) is { } json) return JsonSerializer.Deserialize<List<Event>>(json, Json.Options)!;
        var p = ctx.Profile;
        var query = new SignalQuery(month.AddDays(-400), month.AddDays(431), p.CurrentLatitude, p.CurrentLongitude, ctx.Natal, Step);
        var samples = new List<Signal>();
        foreach (var pr in _pure) samples.AddRange(await pr.GetAsync(query, CancellationToken.None));
        var events = EventSession.Run(ctx.Rules, ctx.Schools, Step,
                samples.GroupBy(s => s.At).OrderBy(g => g.Key).Select(g => (g.Key, (IReadOnlyList<Signal>)g.ToList())))
            .Where(e => e.End - e.Start >= Shortest).ToList();
        await cache.SetAsync(key, JsonSerializer.Serialize(events, Json.Options), TimeSpan.FromDays(30), CancellationToken.None);
        return events;
    }
}

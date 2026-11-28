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
public sealed class FrequencyService(IEnumerable<ISignalProvider> providers, ILogger<FrequencyService> log)
{
    public const int LifeYears = 90;
    public static readonly TimeSpan ScanStep = TimeSpan.FromDays(2);

    /// <summary>
    /// The influences worth a lifetime scan: the slow facts (transits, stations, ingresses, gates, times of life).
    /// Hourly things (planetary hours, lunar mansions) are too fast for a two-day step and use their known period.
    /// </summary>
    private static readonly IReadOnlySet<string> ScanSources = new HashSet<string> { "ephemeris", "life-times", "human-design" };

    private readonly ConcurrentDictionary<string, Task<FrequencyTable>> _scans = new();
    private readonly IReadOnlyList<ISignalProvider> _pure =
        providers.Where(p => p.SampleValidity == TimeSpan.Zero && ScanSources.Contains(p.Source)).ToList();

    /// <summary>The table if the scan is done, otherwise <see cref="FrequencyTable.Empty"/> (and the scan starts).</summary>
    public FrequencyTable Get(ProfileContext ctx)
    {
        var task = _scans.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ScanAsync(ctx)));
        return task.IsCompletedSuccessfully ? task.Result : FrequencyTable.Empty;
    }

    /// <summary>Waits for the scan (tests and the narrator, which wants the numbers).</summary>
    public Task<FrequencyTable> GetAsync(ProfileContext ctx) =>
        _scans.GetOrAdd(ctx.ScanKey, _ => Task.Run(() => ScanAsync(ctx)));

    private async Task<FrequencyTable> ScanAsync(ProfileContext ctx)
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
            var table = FrequencyTable.From(session.Finish(), LifeYears);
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

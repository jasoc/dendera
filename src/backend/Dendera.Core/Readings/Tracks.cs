using Dendera.Core.Signals;

namespace Dendera.Core.Readings;

public sealed record TrackSample(DateTimeOffset At, double Intensity, double? Value);

/// <summary>One signal's course over a window: the raw curve of a timeline lane.</summary>
public sealed record SignalTrack(
    string Key, string Kind, string Source, IReadOnlyDictionary<string, string> Tags, string Label, string? Unit,
    IReadOnlyList<TrackSample> Samples)
{
    public double Peak => Samples.Count == 0 ? 0 : Samples.Max(s => s.Intensity);
}

public static class Tracks
{
    /// <summary>Groups samples by key, in time order, with the tags and label of the latest sample.</summary>
    public static IReadOnlyList<SignalTrack> From(IEnumerable<Signal> samples) =>
        samples.GroupBy(s => s.Key)
            .Select(g =>
            {
                var ordered = g.OrderBy(s => s.At).ToList();
                var last = ordered[^1];
                return new SignalTrack(last.Key, last.Kind, last.Source, last.Tags, last.Label, last.Unit,
                    ordered.Select(s => new TrackSample(s.At, s.Intensity, s.Value)).ToList());
            })
            .OrderBy(t => t.Source, StringComparer.Ordinal).ThenBy(t => t.Key, StringComparer.Ordinal)
            .ToList();
}

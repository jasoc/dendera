using System.Collections.Concurrent;
using System.Text;
using Dendera.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>Where the model's text goes while it arrives (set by whoever wants to see it).</summary>
public sealed class LlmProgress
{
    /// <summary>A new answer begins: what came before is thrown away.</summary>
    public Action? OnStart { get; set; }
    public Action<string>? OnText { get; set; }
}

/// <param name="Attempt">Changes when the text starts again from nothing.</param>
/// <param name="From">Where <paramref name="Text"/> begins in the whole.</param>
public sealed record NarrationJobView(string State, DateTimeOffset StartedAt, int Attempt, int From, string Text, string? Error);

/// <summary>
/// The texts being written, detached from the request that asked for them: closing or reloading the page loses nothing.
/// They live in this process; a finished one is kept a little, for who is still watching.
/// </summary>
public sealed class NarrationJobs(IServiceScopeFactory scopes, TimeProvider clock, ILogger<NarrationJobs> log)
{
    private static readonly TimeSpan Kept = TimeSpan.FromMinutes(2);
    private readonly ConcurrentDictionary<string, Job> _jobs = new();
    private readonly Lock _gate = new();

    private sealed class Job(DateTimeOffset startedAt)
    {
        public DateTimeOffset StartedAt { get; } = startedAt;
        public DateTimeOffset? EndedAt;
        public string State = "running";
        public string? Error;
        public int Attempt;
        public readonly StringBuilder Text = new();
    }

    public bool Running(int profileId, string kind, string subject, string lang) =>
        _jobs.TryGetValue(NarrationLocks.Key(profileId, kind, subject, lang), out var j) && j.State == "running";

    /// <summary>Starts writing, or joins the writing already going on.</summary>
    public NarrationJobView Start(int profileId, string kind, string subject, string lang)
    {
        var key = NarrationLocks.Key(profileId, kind, subject, lang);
        lock (_gate)
        {
            foreach (var (k, old) in _jobs) if (old.EndedAt is { } end && clock.GetUtcNow() - end > Kept) _jobs.TryRemove(k, out _);
            if (_jobs.TryGetValue(key, out var running) && running.State == "running") return View(running, 0, 0);
            var job = new Job(clock.GetUtcNow());
            _jobs[key] = job;
            _ = Task.Run(() => RunAsync(job, profileId, kind, subject, lang));
            return View(job, 0, 0);
        }
    }

    public NarrationJobView? Get(int profileId, string kind, string subject, string lang, int attempt, int from) =>
        _jobs.TryGetValue(NarrationLocks.Key(profileId, kind, subject, lang), out var job) ? View(job, attempt, from) : null;

    private static NarrationJobView View(Job job, int attempt, int from)
    {
        lock (job)
        {
            if (attempt != job.Attempt || from < 0 || from > job.Text.Length) from = 0;
            return new NarrationJobView(job.State, job.StartedAt, job.Attempt, from, job.Text.ToString(from, job.Text.Length - from), job.Error);
        }
    }

    private async Task RunAsync(Job job, int profileId, string kind, string subject, string lang)
    {
        string? error = null;
        try
        {
            using var scope = scopes.CreateScope();
            var sp = scope.ServiceProvider;
            var progress = sp.GetRequiredService<LlmProgress>();
            progress.OnStart = () => { lock (job) { job.Attempt++; job.Text.Clear(); } };
            progress.OnText = t => { lock (job) job.Text.Append(t); };
            var p = await sp.GetRequiredService<DenderaDb>().Profiles.SingleAsync(x => x.Id == profileId);
            await sp.GetRequiredService<GlanceService>().WriteAsync(p, kind, subject, lang, CancellationToken.None);
        }
        catch (NarratorException ex) { error = ex.Message; }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Narration {Kind} {Subject} failed", kind, subject);
            error = ex.Message;
        }
        lock (job) (job.Error, job.EndedAt, job.State) = (error, clock.GetUtcNow(), error is null ? "done" : "failed");
    }
}

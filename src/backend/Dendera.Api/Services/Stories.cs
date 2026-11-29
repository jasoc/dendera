using System.Text.Json;
using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Core.Events;
using Dendera.Core.I18n;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>A long story with what the UI and the narrator need: members as views, a plain title, its latest text.</summary>
public sealed record ThemeView(string Id, string Title, DateTimeOffset Start, DateTimeOffset End, double Score,
    IReadOnlyList<EventView> Members, NarrationView? Narration);

/// <summary>The long stories around an instant (deterministic <see cref="Themes"/>), with ids that last.</summary>
public sealed class ThemeService(
    ProfileContextFactory factory, TimelineService timeline, FrequencyService frequencies, ContentStore content, NarrationStore narrations,
    ViewCache cache, DenderaDb db, TimeProvider clock)
{
    /// <summary>Cards the scheduler writes by itself: the strongest themes.</summary>
    public const int AutoCards = 3;

    public async Task<IReadOnlyList<ThemeView>> ThemesAsync(Profile p, DateTimeOffset at, string lang, CancellationToken ct)
    {
        // The themes of a day are kept for 12 hours; their cards are read fresh every time.
        var ctx = factory.Create(p);
        var list = await cache.GetOrAddAsync($"stories:{p.Id}:{ctx.ScanKey}:{lang}:{at.UtcDateTime:yyyyMMdd}", TimeSpan.FromHours(12),
            () => ComputeAsync(ctx, at, lang, ct), ct);
        var result = new List<ThemeView>();
        foreach (var t in list) result.Add(t with { Narration = await narrations.GetAsync(p.Id, "story", t.Id, Locales.Resolve(lang), null, ct) });
        return result;
    }

    private async Task<List<ThemeView>> ComputeAsync(ProfileContext ctx, DateTimeOffset at, string lang, CancellationToken ct)
    {
        var result = await timeline.ComputeAsync(ctx, at.AddDays(-120), at.AddDays(240), TimeSpan.FromHours(12), ct);
        var views = new ViewBuilder(content.For(lang), content.Book, await frequencies.GetCompleteAsync(ctx));
        var byId = result.Events.DistinctBy(e => e.Id).ToDictionary(e => e.Id, views.Event);
        var themes = Themes.Build(result.Events.DistinctBy(e => e.Id).Select(e => (e, byId[e.Id].Tier, byId[e.Id].Score)), 6)
            .Where(t => t.Start <= at.AddDays(60) && t.End >= at.AddDays(-7))
            .ToList();
        var ids = await StoryIds.AssignAsync(db, ctx.Profile.Id, themes, e => byId[e.Id].Title, e => byId[e.Id].Tier, clock.GetUtcNow(), ct);
        return themes.Select((t, i) =>
        {
            var members = t.Members.Select(e => byId[e.Id]).ToList();
            return new ThemeView(ids[i], string.Join(" · ", members.Take(2).Select(m => m.Title)), t.Start, t.End, t.Score, members, null);
        }).ToList();
    }
}

public static class StoryIds
{
    /// <summary>Gives each theme the id of the stored story it continues, or a new one, and stores what it is now.</summary>
    public static async Task<IReadOnlyList<string>> AssignAsync(DenderaDb db, int profileId, IReadOnlyList<Theme> themes,
        Func<Event, string> title, Func<Event, int> tier, DateTimeOffset now, CancellationToken ct)
    {
        var rows = await db.Stories.Where(s => s.ProfileId == profileId).ToListAsync(ct);
        var free = rows.Select(r => (r.Id, Bodies: (IReadOnlyList<string>)r.Bodies.Split(',', StringSplitOptions.RemoveEmptyEntries),
            Members: (IReadOnlyList<ToldEvent>)JsonSerializer.Deserialize<List<ToldEvent>>(r.MembersJson, Json.Options)!)).ToList();
        var ids = new List<string>();
        foreach (var t in themes)
        {
            var id = Themes.Continues(t, free);
            free.RemoveAll(f => f.Id == id);
            var row = rows.FirstOrDefault(r => r.Id == id);
            if (row is null)
            {
                id = t.Id;
                for (var n = 2; rows.Any(r => r.Id == id); n++) id = $"{t.Id}-{n}";
                row = db.Stories.Add(new Story { Id = id, ProfileId = profileId }).Entity;
                rows.Add(row);
            }
            row.Bodies = string.Join(',', t.Members.SelectMany(Themes.BodiesOf).Distinct().Order(StringComparer.Ordinal));
            row.MembersJson = JsonSerializer.Serialize(t.Members.Select(e =>
                new ToldEvent(e.RuleKey, e.SubjectKey, title(e), e.Start, e.End, e.Peaks, tier(e))), Json.Options);
            (row.Start, row.End, row.UpdatedAt) = (t.Start, t.End, now);
            ids.Add(row.Id);
        }
        await db.SaveChangesAsync(ct);
        return ids;
    }
}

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

/// <summary>The crowded season around an instant (deterministic <see cref="Themes"/> on the whole life), with an id that lasts.</summary>
public sealed class ThemeService(
    ProfileContextFactory factory, FrequencyService frequencies, ContentStore content, NarrationStore narrations, ViewCache cache, DenderaDb db, TimeProvider clock)
{
    public const int MaxMembers = 24;
    /// <summary>A season is shown a little before it begins and after it ends.</summary>
    private static readonly TimeSpan Before = TimeSpan.FromDays(60), After = TimeSpan.FromDays(7);

    /// <summary>Every season of the life, oldest first.</summary>
    public async Task<IReadOnlyList<ThemeView>> LifeAsync(Profile p, string lang, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        return await cache.GetOrAddAsync($"eras:{p.Id}:{ctx.ScanKey}:{FrequencyService.RulesHash(ctx)}:{lang}", TimeSpan.FromDays(30), async () =>
        {
            var views = new ViewBuilder(content.For(lang), content.Book, await frequencies.GetCompleteAsync(ctx));
            var themes = Themes.Build(await frequencies.LifeEventsAsync(ctx));
            var ids = await StoryIds.AssignAsync(db, p.Id, themes, e => views.Event(e).Title, e => views.Event(e).Tier, clock.GetUtcNow(), ct);
            return themes.Select((t, i) =>
            {
                var members = t.Members.Take(MaxMembers).Select(views.Event).ToList();
                return new ThemeView(ids[i], string.Join(" · ", members.Take(3).Select(m => m.Title)), t.Start, t.End, t.Score, members, null);
            }).ToList();
        }, ct);
    }

    public async Task<IReadOnlyList<ThemeView>> ThemesAsync(Profile p, DateTimeOffset at, string lang, CancellationToken ct)
    {
        var result = new List<ThemeView>();
        foreach (var t in (await LifeAsync(p, lang, ct)).Where(t => t.Start <= at + Before && t.End >= at - After))
            result.Add(t with { Narration = await narrations.GetAsync(p.Id, "story", t.Id, Locales.Resolve(lang), null, ct) });
        return result;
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

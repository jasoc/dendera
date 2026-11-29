using System.Text.Json;
using System.Text.RegularExpressions;
using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Api.Services;
using Dendera.Core.Events;
using Dendera.Core.Signals;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Dendera.Api.Tests;

public class GlanceTests
{
    private static readonly DateTimeOffset Day = new(2026, 11, 29, 0, 0, 0, TimeSpan.Zero);

    private static Event Storm(double peakShiftHours = 0) => new("", "pressure-swing", "observatory", EventFamilies.Fact, "pressure-change", "pressure",
        new Dictionary<string, string>(), Day.AddHours(8 + peakShiftHours), Day.AddHours(16 + peakShiftHours), [Day.AddHours(12 + peakShiftHours)], 1, 9, "hPa",
        false, false, [], [], null, null, 0, []);

    private static GlanceInputs Inputs(IServiceProvider sp, Profile p, params Event[] events)
    {
        var content = sp.GetRequiredService<ContentStore>();
        var views = events.Select(new ViewBuilder(content.For("it"), content.Book, FrequencyTable.Empty).Event).ToList();
        return new GlanceInputs(sp.GetRequiredService<ProfileContextFactory>().Create(p), "2026-11-29", Day, Day.AddDays(1), views, views, [], []);
    }

    /// <summary>An answer citing the first event id found in the request.</summary>
    private static string Good(string body)
    {
        var id = Regex.Match(body, "[0-9a-f]{16}-[0-9]{8}").Value;
        return JsonSerializer.Serialize(new { headline = "Prova", paragraphs = new[] { new { text = "Testo", cites = new[] { id } } }, journal = new[] { "x" } });
    }

    private static Task<NarrationView> Ensure(Fixture f, Profile p, double shift = 0) => f.In(sp =>
        sp.GetRequiredService<NarrationWriter>().EnsureAsync(p.Id, "day", "2026-11-29", "it", () => Task.FromResult(Inputs(sp, p, Storm(shift))), default));

    private static Task<NarrationView> Write(Fixture f, Profile p) => f.In(sp =>
        sp.GetRequiredService<NarrationWriter>().WriteAsync(p.Id, "day", "2026-11-29", "it", () => Task.FromResult(Inputs(sp, p, Storm())), default));

    [Fact]
    public async Task Ensuring_ten_times_with_a_moving_forecast_calls_the_model_once()
    {
        using var f = new Fixture();
        f.Llm.Answer = Good;
        var p = f.Profile();
        for (var i = 0; i < 10; i++) { await Ensure(f, p, i * 3); f.Clock.Now += TimeSpan.FromHours(1); }
        Assert.Equal(1, f.Llm.Calls);
        Assert.Equal(1, await f.In(sp => sp.GetRequiredService<DenderaDb>().NarrationVersions.CountAsync()));
    }

    [Fact]
    public async Task Two_at_once_call_the_model_once_and_rewriting_appends()
    {
        using var f = new Fixture();
        f.Llm.Answer = Good;
        var p = f.Profile();
        await Task.WhenAll(Ensure(f, p), Ensure(f, p));
        Assert.Equal(1, f.Llm.Calls);

        Assert.Equal(2, (await Write(f, p)).Number);
        Assert.Equal(3, (await Write(f, p)).Number);
        var versions = await f.In(sp => sp.GetRequiredService<NarrationStore>().VersionsAsync(p.Id, "day", "2026-11-29", "it", default));
        Assert.Equal(["manual", "manual", "first"], versions.Select(v => v.Trigger));
        Assert.Equal(3, f.Llm.Calls);
    }

    [Fact]
    public async Task An_invalid_answer_is_retried_once_then_stores_nothing_and_pauses()
    {
        using var f = new Fixture();
        f.Llm.Answer = _ => """{"headline":"x","paragraphs":[{"text":"y","cites":["nope"]}]}""";
        var p = f.Profile();
        await Assert.ThrowsAsync<NarratorException>(() => Write(f, p));
        Assert.Equal(2, f.Llm.Calls);
        Assert.Equal(0, await f.In(sp => sp.GetRequiredService<DenderaDb>().NarrationVersions.CountAsync()));
        var locks = f.Services.GetRequiredService<NarrationLocks>();
        var key = NarrationLocks.Key(p.Id, "day", "2026-11-29", "it");
        Assert.True(locks.Paused(key, f.Clock.Now.AddHours(5)));
        Assert.False(locks.Paused(key, f.Clock.Now.AddHours(7)));
    }

    [Fact]
    public async Task A_peak_two_hours_later_is_fresh_and_nine_hours_later_is_stale()
    {
        using var f = new Fixture();
        f.Llm.Answer = Good;
        var p = f.Profile();
        await Ensure(f, p);
        Task<IReadOnlyList<GlanceReason>> Reasons(params Event[] now) => f.In(async sp => NarrationWriter.Reasons("day",
            (await sp.GetRequiredService<NarrationStore>().RowAsync(p.Id, "day", "2026-11-29", "it", null, default))!, Inputs(sp, p, now)));
        Assert.Empty(await Reasons(Storm(2)));
        Assert.Equal(["moved"], (await Reasons(Storm(9))).Select(r => r.Kind));
        Assert.Equal(["gone"], (await Reasons()).Select(r => r.Kind));
        p.Schools = "tcm";
        Assert.Contains("schools", (await Reasons(Storm())).Select(r => r.Kind));
    }

    [Fact]
    public async Task Story_ids_stay_the_same_over_sixty_days_and_the_hourly_pass_writes_each_document_once()
    {
        using var f = new Fixture();
        f.Llm.Answer = Good;
        var p = f.Profile();
        Task<IReadOnlyList<ThemeView>> Stories() => f.In(sp => sp.GetRequiredService<ThemeService>().ThemesAsync(p, f.Clock.Now, "it", default));
        for (var i = 0; i < 3; i++)
            await f.In(async sp => { await sp.GetRequiredService<GlanceService>().EnsureCurrentAsync(p, 1, default); return 0; });
        Assert.Equal(f.Llm.Calls, await f.In(sp => sp.GetRequiredService<DenderaDb>().NarrationVersions.CountAsync()));

        // A story seen on two days (the same moving bodies, a shared strongest member) keeps its id.
        var first = await Stories();
        Assert.NotEmpty(first);
        for (var d = 10; d <= 60; d += 10)
        {
            f.Clock.Now += TimeSpan.FromDays(10);
            foreach (var later in await Stories())
                foreach (var before in first.Where(s => s.Members.Any(m => m.RuleKey == later.Members[0].RuleKey && m.SubjectKey == later.Members[0].SubjectKey
                             && m.Start <= later.Members[0].End && m.End >= later.Members[0].Start)))
                    Assert.Equal(before.Id, later.Id);
        }
    }
}

using Dendera.Api.Data;
using Dendera.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Dendera.Api.Tests;

public class JournalTests
{
    private const string Text = "Oggi niente nausea ma mal di testa forte dalle tre, poi ho lavorato fino a sera senza fermarmi mai.";

    [Fact]
    public async Task Reading_needs_consent_drops_what_is_not_said_and_keeps_the_persons_corrections()
    {
        using var f = new Fixture();
        f.Llm.Answer = _ => """
            {"observations":[
              {"code":"headache","value":3,"quote":"mal di testa forte","onset":"15:00","confidence":0.9},
              {"code":"nausea","value":0,"quote":"niente nausea","onset":null,"confidence":0.9},
              {"code":"anger","value":9,"quote":"oggi","confidence":0.9},
              {"code":"joy","value":2,"quote":"che bello","confidence":0.9},
              {"code":"worry","value":2,"quote":"oggi","confidence":0.2},
              {"code":"made-up","value":1,"quote":"oggi","confidence":0.9}],
             "other":["ho lavorato fino a sera","mai detto"]}
            """;
        var p = f.Profile();
        var id = await f.In(async sp =>
        {
            var db = sp.GetRequiredService<DenderaDb>();
            var t = new JournalText { ProfileId = p.Id, Date = new DateOnly(2026, 11, 28), Text = Text };
            db.JournalTexts.Add(t);
            await db.SaveChangesAsync();
            return t.Id;
        });
        Task Read() => f.In(async sp => { await sp.GetRequiredService<JournalReader>().ReadAsync(id, default); return 0; });
        Task<List<JournalObservation>> Rows() => f.In(sp => sp.GetRequiredService<DenderaDb>().Observations.ToListAsync());

        await Read();
        Assert.Equal(0, f.Llm.Calls);

        await f.In(async sp => { await sp.GetRequiredService<JournalService>().SetConsentAsync(true, default); return 0; });
        await Read();
        var rows = await Rows();
        Assert.Equal(["headache", "nausea", "other"], rows.Where(o => o.Source == "llm").Select(o => o.Code).Order());
        Assert.Equal(new TimeOnly(15, 0), rows.Single(o => o.Code == "headache").Onset);
        Assert.All(rows.Where(o => o.Source == "implied"), o => Assert.Equal(0, o.Value));
        Assert.Contains(rows, o => o is { Code: "anger", Source: "implied" });
        Assert.DoesNotContain(rows, o => o is { Code: "mood" });

        await f.In(async sp =>
        {
            var db = sp.GetRequiredService<DenderaDb>();
            var o = await db.Observations.SingleAsync(x => x.Code == "headache");
            (o.Value, o.Status) = (1, "edited");
            await db.SaveChangesAsync();
            return 0;
        });
        await Read();
        var again = await Rows();
        Assert.Equal(rows.Count, again.Count);
        Assert.Equal(1, again.Single(o => o.Code == "headache").Value);
    }
}

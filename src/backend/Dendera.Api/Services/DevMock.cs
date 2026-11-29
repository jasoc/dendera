using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Core.Events;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Services;

/// <summary>
/// Development only: a believable past (journal, predictions, texts of the narrator), seeded, without any model, all
/// marked mock. Running it again replaces it; a day with the person's own words is never touched.
/// </summary>
public sealed partial class DevMock(DenderaDb db, ProfileContextFactory factory, TimelineService timeline, ContentStore content, TimeProvider clock,
    GlanceService glances, NarrationStore store, ThemeService themes, CorrespondenceService correspondences)
{
    /// <summary>What the mock hides in the journal, for the correspondences to find: P(symptom) inside and outside.</summary>
    private sealed record Planted(string Code, double In, double Out, Func<Event, bool> Match, int PadDays = 0);

    private static readonly Planted[] Plants =
    [
        new("headache", .75, .10, e => e.Rule == "pressure-swing"),
        new("insomnia", .65, .12, e => e.Rule == "full-moon", 1),
        new("anxiety", .55, .15, e => e.Rule == "geomagnetic-storm"),
        new("heaviness", .60, .20, e => e.Rule == "humid-air"),
        new("headache", .45, .18, e => e.Rule == "retrograde" && e.Subjects.GetValueOrDefault("body") == "saturn"),
        new("confusion", .50, .20, e => e.Rule == "retrograde" && e.Subjects.GetValueOrDefault("body") == "mercury"),
        new("anger", .50, .15, e => e.Rule == "transit" && e.Subjects.GetValueOrDefault("transitBody") == "mars"),
    ];

    private static readonly Dictionary<string, string[]> Phrases = new()
    {
        ["headache"] = ["mal di testa dal mattino", "testa che pulsa", "un cerchio alla testa"],
        ["insomnia"] = ["non ho chiuso occhio", "notte in bianco", "insonnia fino alle quattro"],
        ["anxiety"] = ["ansia senza motivo", "agitazione addosso tutto il giorno", "un'ansia sottile"],
        ["heaviness"] = ["gambe di piombo", "mi sentivo pesante", "corpo pesante"],
        ["confusion"] = ["testa confusa", "ho sbagliato due appuntamenti", "non riuscivo a mettere in fila i pensieri"],
        ["anger"] = ["ho perso la pazienza", "nervi a fior di pelle", "una rabbia improvvisa"],
        ["knee-pain"] = ["il ginocchio dava fastidio", "dolore al ginocchio sulle scale"],
        ["alcohol"] = ["due bicchieri di vino a cena"],
        ["late-night"] = ["ho fatto molto tardi"],
    };
    private static readonly string[] Opening = ["Giornata normale al lavoro, poi la spesa e una passeggiata breve.", "Mattina lenta, pomeriggio pieno di cose da finire in casa.", "Ho visto amici dopo il lavoro e sono tornato a piedi.", "Giornata tranquilla, letto un po' e cucinato qualcosa di buono."];
    private static readonly string[] Quiet = ["Niente di particolare da segnare, corpo in pace.", "Sono stato bene, senza disturbi da raccontare.", "Tutto sommato una giornata leggera e senza intoppi."];

    public async Task<int> CountAsync(int profileId, CancellationToken ct) =>
        await db.JournalTexts.CountAsync(t => t.ProfileId == profileId && t.Source == "mock", ct)
        + await db.NarrationVersions.CountAsync(v => v.Trigger == "mock" && db.Narrations.Any(n => n.Id == v.NarrationId && n.ProfileId == profileId), ct)
        + await db.Predictions.CountAsync(x => x.ProfileId == profileId && x.Mock, ct);

    public async Task DeleteAsync(int profileId, IReadOnlySet<string> what, CancellationToken ct)
    {
        if (what.Contains("journal"))
        {
            await db.Observations.Where(o => o.ProfileId == profileId && o.Source == "mock").ExecuteDeleteAsync(ct);
            await db.JournalTexts.Where(t => t.ProfileId == profileId && t.Source == "mock").ExecuteDeleteAsync(ct);
            await db.Readings.Where(r => r.ProfileId == profileId && r.RuleVersion.EndsWith("+mock")).ExecuteDeleteAsync(ct);
        }
        if (what.Contains("narrations"))
        {
            await db.NarrationVersions.Where(v => v.Trigger == "mock" && db.Narrations.Any(n => n.Id == v.NarrationId && n.ProfileId == profileId)).ExecuteDeleteAsync(ct);
            await db.Narrations.Where(n => n.ProfileId == profileId && !db.NarrationVersions.Any(v => v.NarrationId == n.Id)).ExecuteDeleteAsync(ct);
        }
        if (what.Contains("suggestions")) await db.Predictions.Where(x => x.ProfileId == profileId && x.Mock).ExecuteDeleteAsync(ct);
    }

    public async Task CreateAsync(Profile p, int days, IReadOnlySet<string> what, CancellationToken ct)
    {
        await DeleteAsync(p.Id, what, ct);
        if (what.Contains("journal")) await JournalAsync(p, days, ct);
        if (what.Contains("narrations")) await NarrationsAsync(p, ct);
        if (what.Contains("suggestions")) await SuggestionsAsync(p, ct);
        db.ChangeTracker.Clear();
    }

    /// <summary>The suggestions that come out of the mock journal, marked mock, with their text and a few past ones already scored.</summary>
    private async Task SuggestionsAsync(Profile p, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var today = factory.Create(p).LocalDate(clock.GetUtcNow());
        var (list, _, _) = await correspondences.SuggestionsAsync(p, p.Language, true, ct);
        foreach (var row in await db.Predictions.Where(x => x.ProfileId == p.Id).ToListAsync(ct)) row.Mock = true;
        for (var i = 0; i < 9 && list.Count > 0; i++)
            db.Predictions.Add(new JournalPrediction
            {
                ProfileId = p.Id, CorrespondenceId = list[i % list.Count].Id, EventKey = $"mock-{i}", Code = list[i % list.Count].Code, From = today.AddDays(-12 - i * 9), To = today.AddDays(-10 - i * 9),
                Level = list[i % list.Count].Level, CreatedAt = clock.GetUtcNow().AddDays(-16 - i * 9), Mock = true,
            });
        await db.SaveChangesAsync(ct);
    }

    private static readonly Dictionary<string, string[]> Headlines = new()
    {
        ["day"] = ["Giornata da prendere larga: il corpo chiede tregua e la testa corre.", "Aria pesante, pensieri lenti: oggi basta la metà delle cose.", "Si parte piano e si arriva bene, se non si forza."],
        ["week"] = ["Settimana in salita fino a giovedì, poi si respira.", "Prima le cose serie, nel weekend le altre.", "Una settimana che lavora sotto, senza fare rumore."],
        ["month"] = ["Un mese che sistema i conti lasciati aperti.", "La prima metà tira, la seconda restituisce.", "Mese di soglia: si chiude qualcosa, senza strappi."],
        ["year"] = ["L'anno in cui le cose si fanno più vere.", "Un anno che toglie il superfluo e tiene l'osso.", "Si cambia passo in primavera e si capisce perché in autunno."],
        ["chapter"] = ["Il capitolo in cui si costruisce con quello che resta.", "Anni di struttura: si impara a reggere.", "Qui si sceglie che cosa vale la pena portare."],
        ["self"] = ["Testa veloce e radici lente: le due cose non litigano, si alternano.", "Uno che sente prima e spiega dopo.", "Chi ti conosce sa che il silenzio è il tuo modo di pensare."],
        ["suggestions"] = ["Il diario dice: occhio alla testa, quando cambia il tempo.", "Può tornare quello che torna sempre: segnalo stasera.", "Poche certezze, ma una si ripete."],
        ["story"] = ["Il tuo cielo sta cambiando pelle, e se la prende comoda.", "Una spinta lunga, che torna tre volte prima di finire.", "Una storia di pazienza: il grosso succede quando nessuno guarda."],
    };
    private static readonly string[] Bodies = ["Il filo è {0}: non fa rumore, ma lo senti nel corpo prima che nella testa.", "Intorno c'è {0}, e dà il tono a tutto il resto.", "Tieni d'occhio {0}: è lì che la cosa si vede meglio."];

    /// <summary>Three versions per level and for three stories. The day's last one is out of date on purpose, the week's is fresh.</summary>
    private async Task NarrationsAsync(Profile p, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var wanted = (await glances.BoardAsync(p, now, p.Language, ct)).Select(l => (l.Kind, l.Subject))
            .Append((Kind: "suggestions", Subject: Periods.Iso(factory.Create(p).LocalDate(now))))
            .Concat((await themes.ThemesAsync(p, now, p.Language, ct)).Take(3).Select(t => (Kind: "story", Subject: t.Id))).ToList();
        foreach (var (kind, subject) in wanted)
        {
            if ((await store.VersionsAsync(p.Id, kind, subject, p.Language, ct)).Any(v => v.Trigger != "mock")) continue;
            if (await glances.InputsAsync(p, kind, subject, p.Language, ct) is not { } inputs) continue;
            for (var i = 0; i < 3; i++)
            {
                var paragraphs = new System.Text.Json.Nodes.JsonArray();
                for (var k = 0; k < Math.Min(2, inputs.Told.Count); k++)
                {
                    var e = inputs.Told[(i + k) % inputs.Told.Count];
                    paragraphs.Add(new System.Text.Json.Nodes.JsonObject
                    {
                        ["text"] = string.Format(Bodies[(i + k) % Bodies.Length], e.Title), ["cites"] = new System.Text.Json.Nodes.JsonArray(e.Key),
                    });
                }
                var json = new System.Text.Json.Nodes.JsonObject { ["headline"] = Headlines[kind][i], ["paragraphs"] = paragraphs, ["journal"] = new System.Text.Json.Nodes.JsonArray("com'è il sonno") };
                var version = NarrationWriter.Version("mock", "prova", "mock", json, inputs);
                if (kind == "day")
                {
                    // It told something that then did not happen.
                    var told = inputs.Told.Select(NarrationWriter.Told).Append(new ToldEvent("observatory/geomagnetic-storm", "mock", "Tempesta geomagnetica", now.AddHours(-3), now.AddHours(3), [now], 3));
                    version.InputsJson = System.Text.Json.JsonSerializer.Serialize(told, Json.Options);
                }
                version.CreatedAt = now.AddHours(-(3 - i) * 9);
                await store.AppendAsync(p.Id, kind, subject, p.Language, version, ct);
            }
        }
    }

    private async Task JournalAsync(Profile p, int days, CancellationToken ct)
    {
        var ctx = factory.Create(p);
        var now = clock.GetUtcNow();
        var today = ctx.LocalDate(now);
        var first = today.AddDays(-days);
        var events = (await timeline.ComputeAsync(ctx, ctx.Midnight(first), now, TimeSpan.FromHours(6), ct)).Events;
        var rng = new Random(20261129 + p.Id);
        var written = (await db.JournalTexts.Where(t => t.ProfileId == p.Id && t.Source == "user").Select(t => t.Date).ToListAsync(ct))
            .Concat(await db.Observations.Where(o => o.ProfileId == p.Id && o.Source != "mock").Select(o => o.Date).Distinct().ToListAsync(ct)).ToHashSet();
        var spans = Plants.Select(pl => events.Where(e => e.Family == EventFamilies.Fact && pl.Match(e))
            .Select(e => (From: ctx.LocalDate(e.Peaks.Count == 1 && pl.PadDays > 0 ? e.Peaks[0] : e.Start).AddDays(-pl.PadDays),
                To: ctx.LocalDate(e.Peaks.Count == 1 && pl.PadDays > 0 ? e.Peaks[0] : e.End).AddDays(pl.PadDays))).ToList()).ToList();
        double mood = 2.5, energy = 2.5, sleep = 2.5;
        double Walk(double v) => Math.Clamp(v + (2.4 - v) * .25 + (rng.NextDouble() - .5) * 1.8, 0, 4);
        var texts = new List<(JournalText Text, List<(string Code, double Value, string? Quote)> Values)>();
        for (var d = first; d < today; d = d.AddDays(1))
        {
            (mood, energy, sleep) = (Walk(mood), Walk(energy), Walk(sleep));
            var skip = rng.NextDouble() >= .85;
            var confounder = rng.NextDouble() < .10 ? rng.Next(2) == 0 ? "alcohol" : "late-night" : null;
            var said = new Dictionary<string, double>();
            // The strongest rate that applies decides, so overlapping causes do not add up.
            foreach (var code in Plants.Select(x => x.Code).Append("knee-pain").Distinct())
            {
                var rate = code == "knee-pain" ? .05 : 0.0;
                for (var i = 0; i < Plants.Length; i++)
                    if (Plants[i].Code == code) rate = Math.Max(rate, spans[i].Any(s => d >= s.From && d <= s.To) ? Plants[i].In : Plants.Where(x => x.Code == code).Min(x => x.Out));
                if (confounder is not null && code is "headache" or "insomnia") rate = Math.Max(rate, .4);
                if (rng.NextDouble() < rate) said[code] = code == "insomnia" ? 1 : 1 + rng.Next(3);
            }
            if (skip || written.Contains(d)) continue;
            if (confounder is not null) said[confounder] = confounder == "alcohol" ? 2 : 1;
            var parts = new List<string> { Opening[rng.Next(Opening.Length)] };
            var values = new List<(string, double, string?)>();
            foreach (var (code, value) in said)
            {
                var phrase = Phrases[code][rng.Next(Phrases[code].Length)];
                parts.Add(char.ToUpperInvariant(phrase[0]) + phrase[1..] + ".");
                values.Add((code, value, char.ToUpperInvariant(phrase[0]) + phrase[1..]));
            }
            if (said.Count == 0) parts.Add(Quiet[rng.Next(Quiet.Length)]);
            foreach (var code in Plants.Select(x => x.Code).Append("knee-pain").Distinct().Where(c => !said.ContainsKey(c))) values.Add((code, 0, null));
            values.Add(("mood", Math.Round(mood - (said.ContainsKey("anger") ? .8 : 0) < 0 ? 0 : mood - (said.ContainsKey("anger") ? .8 : 0)), null));
            values.Add(("energy", Math.Round(Math.Max(0, energy - (said.ContainsKey("heaviness") ? .8 : 0))), null));
            values.Add(("sleep-quality", Math.Round(Math.Max(0, sleep - (said.ContainsKey("insomnia") ? 1.5 : 0))), null));
            var at = ctx.Midnight(d).AddHours(21);
            texts.Add((new JournalText { ProfileId = p.Id, Date = d, At = new TimeOnly(21, 0), Text = string.Join(' ', parts), Source = "mock", CreatedAt = at, ExtractedAt = at }, values));
        }
        db.JournalTexts.AddRange(texts.Select(t => t.Text));
        await db.SaveChangesAsync(ct);
        foreach (var (text, values) in texts)
            db.Observations.AddRange(values.Select(v => new JournalObservation
            {
                ProfileId = p.Id, Date = text.Date, TextId = text.Id, Code = v.Code, Value = v.Value, Quote = v.Quote, Source = "mock", ExtractorVersion = "mock",
            }));
        // The schools' predictions as if they had been registered the day before.
        db.Readings.AddRange(events.Where(e => e.Family == EventFamilies.Reading && e.End > e.Start && e.End < now).DistinctBy(e => e.Id).Select(e => new ReadingSnapshot
        {
            ProfileId = p.Id, EventId = "mock|" + e.Id, RuleKey = e.RuleKey, SubjectKey = e.SubjectKey, School = e.Owner,
            RuleVersion = (content.Book.School(e.Owner)?.Version ?? "") + "+mock", Start = e.Start, End = e.End, Valence = e.Valence ?? "",
            Zones = string.Join(',', e.Zones), Weight = e.Weight, CreatedAt = e.Start.AddDays(-1),
        }));
        await db.SaveChangesAsync(ct);
    }
}

public static class DevMockEndpoints
{
    public static void MapDevMock(this IEndpointRouteBuilder app)
    {
        static IReadOnlySet<string> What(string? what) => (what ?? "journal,narrations,suggestions").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToHashSet();
        app.MapGet("/api/dev/mock", async (int profile, DevMock mock, CancellationToken ct) => Results.Ok(new { count = await mock.CountAsync(profile, ct) }));
        app.MapPost("/api/dev/mock", async (int profile, int? days, string? what, DenderaDb db, OwnerScope owner, DevMock mock, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, profile) is not { } p) return Results.NotFound();
            await mock.CreateAsync(p, Math.Clamp(days ?? 500, 1, 700), What(what), ct);
            return Results.Ok(new { count = await mock.CountAsync(profile, ct) });
        });
        app.MapDelete("/api/dev/mock", async (int profile, string? what, DenderaDb db, OwnerScope owner, DevMock mock, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, profile) is null) return Results.NotFound();
            await mock.DeleteAsync(profile, What(what), ct);
            return Results.Ok(new { count = await mock.CountAsync(profile, ct) });
        });
    }
}

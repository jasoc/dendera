using Dendera.Api.Data;
using Dendera.Api.Services;
using Dendera.Core.Journal;
using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Endpoints;

public sealed record TextInput(string Text, TimeOnly? At);
public sealed record ObservationInput(string Code, double Value);
public sealed record ObservationEdit(double? Value, bool? Rejected);
public sealed record OnsetInput(TimeOnly? Time);
public sealed record ConsentInput(bool Llm);
public sealed record AcceptInput(string? Name, string? Scale);

public sealed record ObservationView(long Id, long? TextId, string Code, double Value, TimeOnly? Onset, string? Quote, double Confidence,
    string Source, string Status, bool Counts);
public sealed record JournalTextView(long Id, DateOnly Date, TimeOnly? At, string Text, string Source, DateTimeOffset? ExtractedAt, string? ExtractError);
public sealed record DayValue(string Code, double Value);
public sealed record DaySummary(DateOnly Date, double? Tone, IReadOnlyList<DayValue> Codes, IReadOnlyList<string> Groups, bool Mock);

/// <summary>The journal: texts in the person's words, the values read from them, the person's corrections.</summary>
public static class JournalEndpoints
{
    private const int MaxText = 20000;

    public static void MapJournalApi(this IEndpointRouteBuilder app)
    {
        var j = app.MapGroup("/api/profiles/{id:int}/journal");

        j.MapGet("/vocabulary", async (int id, string? lang, DenderaDb db, OwnerScope owner, JournalService journal, ContentStore content, CancellationToken ct) =>
            await ApiEndpoints.Find(db, owner, id) is { } p ? Results.Ok(await journal.VocabularyAsync(p, content.For(lang ?? p.Language), ct)) : Results.NotFound());

        j.MapGet("/days", async (int id, DateOnly? from, DateOnly? to, DenderaDb db, OwnerScope owner, JournalService journal, ContentStore content, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is null) return Results.NotFound();
            var rows = (await journal.Rows(id, from, to).ToListAsync(ct)).ToLookup(o => o.Date);
            var written = await db.JournalTexts.Where(t => t.ProfileId == id && (from == null || t.Date >= from) && (to == null || t.Date <= to))
                .Select(t => t.Date).Distinct().ToListAsync(ct);
            return Results.Ok(rows.Select(g => g.Key).Union(written).OrderByDescending(d => d)
                .Select(d => Summary(d, rows[d], content.Journal)));
        });

        j.MapGet("/days/{date}", async (int id, DateOnly date, DenderaDb db, OwnerScope owner, JournalService journal, ContentStore content, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is not { } p) return Results.NotFound();
            return Results.Ok(await DayAsync(p, date, db, journal, content, ct));
        });

        j.MapPost("/days/{date}/texts", async (int id, DateOnly date, TextInput input, DenderaDb db, OwnerScope owner, JournalReadQueue queue,
            TimeProvider clock, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(input.Text) || input.Text.Length > MaxText) return Results.BadRequest();
            var text = new JournalText { ProfileId = id, Date = date, At = input.At, Text = input.Text, CreatedAt = clock.GetUtcNow() };
            db.JournalTexts.Add(text);
            await db.SaveChangesAsync(ct);
            queue.Add(text.Id);
            return Results.Ok(View(text));
        });

        j.MapPut("/texts/{textId:long}", async (int id, long textId, TextInput input, DenderaDb db, OwnerScope owner, JournalReadQueue queue, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(input.Text) || input.Text.Length > MaxText) return Results.BadRequest();
            if (await db.JournalTexts.SingleOrDefaultAsync(t => t.Id == textId && t.ProfileId == id, ct) is not { } text) return Results.NotFound();
            var changed = text.Text != input.Text;
            (text.Text, text.At) = (input.Text, input.At ?? text.At);
            if (changed) (text.Source, text.ExtractedAt, text.ExtractError) = ("user", null, null);
            await db.SaveChangesAsync(ct);
            if (changed) queue.Add(text.Id);
            return Results.Ok(View(text));
        });

        j.MapDelete("/texts/{textId:long}", async (int id, long textId, DenderaDb db, OwnerScope owner, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is null) return Results.NotFound();
            return await db.JournalTexts.Where(t => t.Id == textId && t.ProfileId == id).ExecuteDeleteAsync(ct) == 0 ? Results.NotFound() : Results.NoContent();
        });

        j.MapPost("/texts/{textId:long}/read", async (int id, long textId, DenderaDb db, OwnerScope owner, JournalReadQueue queue, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is null) return Results.NotFound();
            if (await db.JournalTexts.SingleOrDefaultAsync(t => t.Id == textId && t.ProfileId == id, ct) is not { } text) return Results.NotFound();
            (text.ExtractedAt, text.ExtractError) = (null, null);
            await db.SaveChangesAsync(ct);
            queue.Add(textId);
            return Results.Accepted();
        });

        // A value given by hand (a chip, a parameter added): one per day and code.
        j.MapPost("/days/{date}/observations", async (int id, DateOnly date, ObservationInput input, DenderaDb db, OwnerScope owner,
            JournalService journal, ContentStore content, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is not { } p) return Results.NotFound();
            var known = (await journal.VocabularyAsync(p, content.For(p.Language), ct)).FirstOrDefault(v => v.Code == input.Code);
            if (known is null || !JournalVocabulary.ValidValue(known.Scale, input.Value)) return Results.BadRequest();
            var row = await db.Observations.FirstOrDefaultAsync(o => o.ProfileId == id && o.Date == date && o.Code == input.Code && o.Source == "chip", ct);
            if (row is null) db.Observations.Add(row = new JournalObservation { ProfileId = id, Date = date, Code = input.Code, Source = "chip" });
            (row.Value, row.Status) = (input.Value, "edited");
            await db.SaveChangesAsync(ct);
            return Results.Ok(await DayAsync(p, date, db, journal, content, ct));
        });

        j.MapPut("/observations/{obsId:long}", async (int id, long obsId, ObservationEdit input, DenderaDb db, OwnerScope owner,
            JournalService journal, ContentStore content, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is not { } p) return Results.NotFound();
            if (await db.Observations.SingleOrDefaultAsync(o => o.Id == obsId && o.ProfileId == id, ct) is not { } row) return Results.NotFound();
            if (input.Value is { } v)
            {
                var scale = (await journal.VocabularyAsync(p, content.For(p.Language), ct)).FirstOrDefault(x => x.Code == row.Code)?.Scale;
                if (scale is null || !JournalVocabulary.ValidValue(scale, v)) return Results.BadRequest();
                (row.Value, row.Status) = (v, "edited");
            }
            if (input.Rejected is { } r) row.Status = r ? "rejected" : "edited";
            await db.SaveChangesAsync(ct);
            return Results.Ok(await DayAsync(p, row.Date, db, journal, content, ct));
        });

        // "Altro": what the reader found no code for becomes a parameter of this person.
        j.MapPost("/observations/{obsId:long}/accept", async (int id, long obsId, AcceptInput input, DenderaDb db, OwnerScope owner,
            JournalService journal, ContentStore content, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is not { } p) return Results.NotFound();
            if (await db.Observations.SingleOrDefaultAsync(o => o.Id == obsId && o.ProfileId == id && o.Code == "other", ct) is not { } row) return Results.NotFound();
            var name = (string.IsNullOrWhiteSpace(input.Name) ? row.Quote ?? "" : input.Name).Trim();
            if (name.Length is 0 or > 100) return Results.BadRequest();
            var scale = JournalVocabulary.Scales.Contains(input.Scale ?? "") ? input.Scale! : "presence";
            var own = (await db.JournalCustoms.Where(c => c.ProfileId == id).ToListAsync(ct)).FirstOrDefault(c => string.Equals(c.Name, name, StringComparison.OrdinalIgnoreCase));
            if (own is null) db.JournalCustoms.Add(own = new JournalCustom { ProfileId = id, Name = name, Scale = scale, Code = "x-" + Dendera.Core.Events.EventMatch.Fnv(name.ToLowerInvariant()) });
            (row.Code, row.Value, row.Status) = (own.Code, 1, "edited");
            await db.SaveChangesAsync(ct);
            return Results.Ok(await DayAsync(p, row.Date, db, journal, content, ct));
        });

        j.MapPut("/days/{date}/onset", async (int id, DateOnly date, OnsetInput input, DenderaDb db, OwnerScope owner, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is null) return Results.NotFound();
            var day = await db.Journal.SingleOrDefaultAsync(x => x.ProfileId == id && x.Date == date, ct);
            if (day is null) db.Journal.Add(day = new JournalDay { ProfileId = id, Date = date });
            day.IllnessOnset = input.Time;
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        // Chi ci azzecca: what goes with what, the schools, and what may be coming.
        j.MapGet("/correspondences", async (int id, bool? clean, string? lang, DenderaDb db, OwnerScope owner, CorrespondenceService service, CancellationToken ct) =>
            await ApiEndpoints.Find(db, owner, id) is { } p ? Results.Ok(await service.ReportAsync(p, clean ?? false, lang ?? p.Language, ct)) : Results.NotFound());
        j.MapGet("/correspondences/{corr}", async (int id, string corr, bool? clean, string? lang, DenderaDb db, OwnerScope owner, CorrespondenceService service, CancellationToken ct) =>
            await ApiEndpoints.Find(db, owner, id) is { } p && await service.DetailAsync(p, corr, clean ?? false, lang ?? p.Language, ct) is { } d ? Results.Ok(d) : Results.NotFound());
        j.MapGet("/suggestions", async (int id, string? lang, DenderaDb db, OwnerScope owner, CorrespondenceService service, CancellationToken ct) =>
        {
            if (await ApiEndpoints.Find(db, owner, id) is not { } p) return Results.NotFound();
            var (list, score, days) = await service.SuggestionsAsync(p, lang ?? p.Language, true, ct);
            return Results.Ok(new { list, score, days, needed = Correspondences.MinDays });
        });

        app.MapGet("/api/settings/journal", async (JournalService journal, CancellationToken ct) => Results.Ok(new { llm = await journal.ConsentAsync(ct) }));
        app.MapPut("/api/settings/journal", async (ConsentInput input, JournalService journal, DenderaDb db, JournalReadQueue queue, CancellationToken ct) =>
        {
            await journal.SetConsentAsync(input.Llm, ct);
            if (input.Llm)
                foreach (var t in await db.JournalTexts.Where(t => t.Source == "user" && t.ExtractedAt == null).Select(t => t.Id).ToListAsync(ct)) queue.Add(t);
            return Results.Ok(new { llm = input.Llm });
        });
    }

    private static JournalTextView View(JournalText t) => new(t.Id, t.Date, t.At, t.Text, t.Source, t.ExtractedAt, t.ExtractError);

    private static DaySummary Summary(DateOnly date, IEnumerable<JournalObservation> rows, JournalVocabulary vocabulary)
    {
        var all = JournalService.Effective(rows).Values.ToList();
        var said = all.Where(o => o.Value > 0 && o.Source != "implied").OrderByDescending(o => o.Value / JournalVocabulary.Max(vocabulary.Find(o.Code)?.Scale ?? "level")).ToList();
        // What stands out first: symptoms, then the levels.
        var top = said.OrderByDescending(o => vocabulary.Find(o.Code)?.AbsentWhenSilent == true).Take(3).ToList();
        return new DaySummary(date, vocabulary.Tone(all.Select(o => (o.Code, o.Value))), top.Select(o => new DayValue(o.Code, o.Value)).ToList(),
            said.Select(o => vocabulary.Find(o.Code)?.Group ?? "own").Distinct().ToList(), all.Any(o => o.Source == "mock"));
    }

    private static async Task<object> DayAsync(Profile p, DateOnly date, DenderaDb db, JournalService journal, ContentStore content, CancellationToken ct)
    {
        var rows = await journal.Rows(p.Id, date, date).OrderBy(o => o.Id).ToListAsync(ct);
        var counts = JournalService.Effective(rows).Values.Select(o => o.Id).ToHashSet();
        // Six chips: the symptoms this person reports most, then the usual suspects.
        var symptoms = content.Journal.For(p.Sex).Where(x => x is { AbsentWhenSilent: true, Confounder: false }).Select(x => x.Code).ToList();
        var often = (await db.Observations.Where(o => o.ProfileId == p.Id && o.Value > 0 && o.Status != "rejected").GroupBy(o => o.Code)
            .Select(g => new { g.Key, N = g.Count() }).ToListAsync(ct)).Where(x => symptoms.Contains(x.Key)).OrderByDescending(x => x.N).Select(x => x.Key);
        var chips = often.Concat(["headache", "fatigue", "anxiety", "insomnia", "back-pain", "bloating"]).Distinct().Take(6).ToList();
        return new
        {
            date,
            texts = (await db.JournalTexts.Where(t => t.ProfileId == p.Id && t.Date == date).OrderBy(t => t.Id).ToListAsync(ct)).Select(View),
            observations = rows.Select(o => new ObservationView(o.Id, o.TextId, o.Code, o.Value, o.Onset, o.Quote, o.Confidence, o.Source, o.Status, counts.Contains(o.Id))),
            onset = (await db.Journal.SingleOrDefaultAsync(x => x.ProfileId == p.Id && x.Date == date, ct))?.IllnessOnset,
            tone = Summary(date, rows, content.Journal).Tone, chips, consent = await journal.ConsentAsync(ct),
        };
    }
}

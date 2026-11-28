# Step 9 — Correspondences, record page, Dal diario

## A — the test (Core, `Dendera.Core/Journal/Correspondences.cs`, replaces `TrackRecord`)

Input:

```csharp
public sealed record DayValue(DateOnly Date, double Value, bool Implied);
public sealed record Series(string Code, string Scale, bool? HigherIsWorse, IReadOnlyList<DayValue> Days);
public sealed record Episodes(string Family, string RuleKey, string? SubjectKey, string Label, IReadOnlyList<(DateOnly From, DateOnly To, DateTimeOffset? KnownAt)> Spans,
    IReadOnlySet<string> Expected, string? Valence);          // Expected: codes a reading predicts; empty for facts
public sealed record Correspondence(string Id, string Family /*prediction|exploration*/, string RuleKey, string? SubjectKey, string Code, int Lag, int Episodes, int EpisodesHit,
    int DaysIn, int DaysOut, double MeanIn, double MeanOut, double Difference, double P, double Q, string Level /*none|clue|match|solid*/, bool Better, DateOnly? DiscoveredOn);
public static IReadOnlyList<Correspondence> Analyze(IReadOnlyList<DateOnly> journalDays, IReadOnlyList<Series> series, IReadOnlyList<Episodes> episodes, CorrespondenceOptions o);
```

1. **Days** = the span from the first to the last journal day; days without a value of the code are missing (ignored), not zero.
2. **In** = a day inside an episode shifted by `lag` ∈ {0, 1, 2}. For predictions a day counts only if `KnownAt` is before that day's midnight.
3. Candidate pairs: *predictions* = rule × `Expected` codes; *explorations* = facts grouped (a) by rule + subject, (b) by rule; × all non-confounder codes. Skip if < 10 valued days, < 3 in, < 3 out, < 2 episodes with a valued day.
4. Statistic: for each lag, `d = mean(in) − mean(out)` divided by the series' standard deviation (skip if 0); keep the lag with the largest |d|.
5. **Null**: circular shift of the whole in/out calendar by `s` days, `s` in 7 … N−7 (all of them if N ≤ 400, otherwise 400 evenly spaced from a seeded start); for each shift recompute the max |d| over the three lags.
   `p = (1 + #{max|d*| ≥ |d|}) / (1 + #shifts)`. Never shuffle single days.
6. Benjamini–Hochberg inside each family separately.
7. `EpisodesHit` = episodes whose mean is on the same side as `d` with respect to `MeanOut`.
8. Levels: `solid` if episodes ≥ 5, q < 0.05, and **confirmed**: discovered on the first 60 % of days (p < 0.1) and same sign with |d| ≥ 0.2 on the rest; `match` if episodes ≥ 3 and q < 0.2;
   `clue` if episodes ≥ 2, |d| ≥ 0.4, hits ≥ 75 %; else `none`. Id = FNV of family|rule|subject|code.
9. `ignoreConfounded` option: drop days with a confounder > 0.

Expected codes of a reading: its zones → parameters with that `Node` (or whose node is an ancestor/descendant); valence `tension` predicts worse, `support` better; others predict only "different".

Service `CorrespondenceService`: episodes of facts recomputed with `TimelineService` by year (cached views; facts are not predictions, so no `KnownAt`), readings from `ReadingSnapshot`. Result cached in `Views`, key with the profile,
schools, last `JournalObservation.CreatedAt` and count. Runs in background after a reading or on demand; `GET /profiles/{id}/correspondences` answers the last result with `computing: true` if running.

Tests: white noise, 200 runs, 300 days, 20 long blocks → share with q < 0.05 ≤ 0.1; planted effect found; a 4-month block with 2 episodes never above `clue`; single-day shuffling would have failed (keep as a comment in the test name);
predictions known after the day are ignored; deterministic.

## B — record page `/diario/chi-ci-azzecca`

Top: "Servono ancora N giorni" if < 10. Then **Che cosa ti succede** (explorations, solid → clue) and **Chi ci azzecca** (schools ranked by confirmed predictions / tested ones, with the lineage, plus the number of tested rules so that 1 of 1 does not beat 20 of 40:
Wilson lower bound). Each item: sentence, dots of episodes (filled = hit), small two-bar drawing, level badge, "i numeri" (days, means, p, q, lag, confounders) closed. Detail `/diario/chi-ci-azzecca/:id`: list of episodes with dates and the
quotes of those days, and where the next episode falls. Toggle "senza i giorni con alcol, viaggi…". Texts via i18n with ICU plurals; levels: Indizio, Corrispondenza, Solida.

## C — suggestions

`JournalPrediction` (table made in step 3): `Id, ProfileId, CorrespondenceId, EventKey, Code, From, To, Level, CreatedAt, FirstShownAt?, Outcome (null|hit|miss|unknown), Mock`. Unique (ProfileId, CorrespondenceId, EventKey).

`SuggestionService.ForAsync(profile, at)`: correspondences ≥ `clue` × events (facts) active now or starting/peaking within 14 days matching rule (+ subject); window = event span (or peak ± 1 day for spans > 20 days) shifted by the lag.
Order: level, |difference|, date. Max 8, one per code per window. Insert the prediction the first time it is produced **and only if `From` is in the future**.
Scoring, daily: after `To`, if a day of the window has a value: hit when on the predicted side of `MeanOut`, else miss; no value → unknown after 3 days.
Hits/misses join the record ("previste 12, azzeccate 8"). Days written after the suggestion was shown (`FirstShownAt` < the text's `CreatedAt`) are marked "già letta" and the record shows both figures.

`GET /profiles/{id}/suggestions?at=` → `[{ id, title ("Possibile mal di testa"), code, node, better, when: {from,to,label}, event: EventView, correspondence: {id, level, sentence}, shown }]`; the call marks `FirstShownAt`.
Titles: `suggestion.bad` "Possibile {param}", `suggestion.good` "Probabile {param} migliore"; every parameter name needs its form: `param.<code>.name` lower case with no article.

Tab and place `/oggi/dal-diario`: the suggestions' glance on top (kind `suggestions`, subject = the day; inputs = the suggestion's event with `RuleKey = "journal/<correspondence id>"`; prompt `suggestions.md`: "non sono certezze, sono
abitudini tue"), then cards: parameter glyph, title, when, event chip with its planet, sentence, level; "apri nel 3D" lights `node` and the event's ribbon. Empty states: no days yet / no correspondences yet / nothing in the next 14 days.
Also a badge with the count on the tab, and the first suggestion in Oggi under the day card.

## D — mock (`what=suggestions`)

Predictions over the past 120 days with `CreatedAt` before the window and real scoring; check that **at least 3 suggestions are visible now**: if none of the planted facts falls in the next 14 days, plant the same effect (parameter `dreams-vivid`,
0.7/0.1) on a rule that has an upcoming event and at least 6 past episodes, and re-run the analysis. Report which.

## Acceptance

With 500 mock days: pressure → headache is Solida, full moon → insomnia at least Corrispondenza, Saturn retrograde → headache at most Indizio, knee-pain absent. With mock deleted: honest empty states. Old `TrackRecord`, its endpoint, its models
and texts are gone; `docs/rules-and-events.md` "The journal's verdict" rewritten.

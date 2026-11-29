using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Data;

public sealed class DenderaDb(DbContextOptions<DenderaDb> options) : DbContext(options)
{
    public DbSet<Profile> Profiles => Set<Profile>();
    public DbSet<JournalDay> Journal => Set<JournalDay>();
    public DbSet<JournalText> JournalTexts => Set<JournalText>();
    public DbSet<JournalObservation> Observations => Set<JournalObservation>();
    public DbSet<JournalCustom> JournalCustoms => Set<JournalCustom>();
    public DbSet<JournalPrediction> Predictions => Set<JournalPrediction>();
    public DbSet<StoredSample> Samples => Set<StoredSample>();
    public DbSet<ReadingSnapshot> Readings => Set<ReadingSnapshot>();
    public DbSet<Narration> Narrations => Set<Narration>();
    public DbSet<NarrationVersion> NarrationVersions => Set<NarrationVersion>();
    public DbSet<LlmCall> LlmCalls => Set<LlmCall>();
    public DbSet<Story> Stories => Set<Story>();
    public DbSet<AppSetting> Settings => Set<AppSetting>();
    public DbSet<SampleDay> SampleDays => Set<SampleDay>();
    public DbSet<CachedView> Views => Set<CachedView>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Profile>(e =>
        {
            e.Property(p => p.Name).HasMaxLength(200);
            e.Property(p => p.BirthPlace).HasMaxLength(300);
            e.Property(p => p.CurrentPlace).HasMaxLength(300);
            e.Property(p => p.HouseSystem).HasMaxLength(20);
            e.Property(p => p.Sex).HasMaxLength(10);
            e.Property(p => p.Schools).HasMaxLength(500);
            e.Property(p => p.OwnerId).HasMaxLength(100);
            e.Property(p => p.Language).HasMaxLength(10);
            e.HasIndex(p => p.OwnerId);
        });

        b.Entity<ReadingSnapshot>(e =>
        {
            e.HasIndex(r => new { r.ProfileId, r.EventId }).IsUnique();
            e.HasIndex(r => new { r.ProfileId, r.Start });
            e.HasOne<Profile>().WithMany().HasForeignKey(r => r.ProfileId).OnDelete(DeleteBehavior.Cascade);
            e.Property(r => r.EventId).HasMaxLength(300);
            e.Property(r => r.RuleKey).HasMaxLength(150);
            e.Property(r => r.SubjectKey).HasMaxLength(200);
            e.Property(r => r.School).HasMaxLength(60);
            e.Property(r => r.RuleVersion).HasMaxLength(30);
            e.Property(r => r.Valence).HasMaxLength(20);
            e.Property(r => r.Zones).HasMaxLength(1000);
        });

        b.Entity<Narration>(e =>
        {
            e.HasIndex(n => new { n.ProfileId, n.Kind, n.Subject, n.Language }).IsUnique();
            e.HasOne<Profile>().WithMany().HasForeignKey(n => n.ProfileId).OnDelete(DeleteBehavior.Cascade);
            e.Property(n => n.Kind).HasMaxLength(20);
            e.Property(n => n.Subject).HasMaxLength(300);
            e.Property(n => n.Language).HasMaxLength(10);
        });

        b.Entity<NarrationVersion>(e =>
        {
            e.HasIndex(v => new { v.NarrationId, v.Number }).IsUnique();
            e.HasOne<Narration>().WithMany().HasForeignKey(v => v.NarrationId).OnDelete(DeleteBehavior.Cascade);
            e.Property(v => v.Trigger).HasMaxLength(10);
            e.Property(v => v.Model).HasMaxLength(200);
            e.Property(v => v.PromptVersion).HasMaxLength(16);
        });

        b.Entity<LlmCall>(e =>
        {
            e.Property(c => c.Purpose).HasMaxLength(200);
            e.Property(c => c.Endpoint).HasMaxLength(500);
            e.Property(c => c.Model).HasMaxLength(200);
            e.Property(c => c.Status).HasMaxLength(20);
        });

        b.Entity<Story>(e =>
        {
            e.HasKey(s => new { s.ProfileId, s.Id });
            e.HasOne<Profile>().WithMany().HasForeignKey(s => s.ProfileId).OnDelete(DeleteBehavior.Cascade);
            e.Property(s => s.Id).HasMaxLength(60);
            e.Property(s => s.Bodies).HasMaxLength(200);
        });

        b.Entity<SampleDay>(e =>
        {
            e.HasKey(x => new { x.Source, x.Place, x.Day });
            e.Property(x => x.Source).HasMaxLength(40);
            e.Property(x => x.Place).HasMaxLength(30);
        });
        b.Entity<CachedView>(e =>
        {
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasMaxLength(300);
        });

        b.Entity<AppSetting>(e =>
        {
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasMaxLength(100);
            e.Property(x => x.Value).HasMaxLength(4000);
        });

        b.Entity<JournalDay>(e =>
        {
            e.HasIndex(j => new { j.ProfileId, j.Date }).IsUnique();
            e.HasOne<Profile>().WithMany().HasForeignKey(j => j.ProfileId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<JournalText>(e =>
        {
            e.HasIndex(t => new { t.ProfileId, t.Date });
            e.HasOne<Profile>().WithMany().HasForeignKey(t => t.ProfileId).OnDelete(DeleteBehavior.Cascade);
            e.Property(t => t.Text).HasMaxLength(20000);
            e.Property(t => t.Source).HasMaxLength(10);
        });
        b.Entity<JournalObservation>(e =>
        {
            e.HasIndex(o => new { o.ProfileId, o.Date });
            e.HasOne<Profile>().WithMany().HasForeignKey(o => o.ProfileId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<JournalText>().WithMany().HasForeignKey(o => o.TextId).OnDelete(DeleteBehavior.Cascade);
            e.Property(o => o.Code).HasMaxLength(60);
            e.Property(o => o.Quote).HasMaxLength(1000);
            e.Property(o => o.Source).HasMaxLength(10);
            e.Property(o => o.Status).HasMaxLength(10);
            e.Property(o => o.ExtractorVersion).HasMaxLength(60);
        });
        b.Entity<JournalCustom>(e =>
        {
            e.HasIndex(c => new { c.ProfileId, c.Code }).IsUnique();
            e.HasOne<Profile>().WithMany().HasForeignKey(c => c.ProfileId).OnDelete(DeleteBehavior.Cascade);
            e.Property(c => c.Code).HasMaxLength(60);
            e.Property(c => c.Name).HasMaxLength(100);
            e.Property(c => c.Scale).HasMaxLength(10);
        });
        b.Entity<JournalPrediction>(e =>
        {
            e.HasIndex(x => new { x.ProfileId, x.CorrespondenceId, x.EventKey }).IsUnique();
            e.HasOne<Profile>().WithMany().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
            e.Property(x => x.CorrespondenceId).HasMaxLength(100);
            e.Property(x => x.EventKey).HasMaxLength(40);
            e.Property(x => x.Code).HasMaxLength(60);
            e.Property(x => x.Level).HasMaxLength(20);
            e.Property(x => x.Outcome).HasMaxLength(20);
        });

        b.Entity<StoredSample>(e =>
        {
            e.HasIndex(s => new { s.Source, s.Place, s.Key, s.At }).IsUnique();
            e.HasIndex(s => new { s.Source, s.At });
            e.Property(s => s.Source).HasMaxLength(50);
            e.Property(s => s.Key).HasMaxLength(100);
            e.Property(s => s.Kind).HasMaxLength(50);
            e.Property(s => s.Unit).HasMaxLength(30);
            e.Property(s => s.Label).HasMaxLength(200);
            e.Property(s => s.Detail).HasMaxLength(500);
            e.Property(s => s.TagsJson).HasMaxLength(2000);
        });
    }
}

public static class Sexes
{
    public const string Female = "female", Male = "male", Intersex = "intersex";

    public static bool IsValid(string? sex) => sex is Female or Male or Intersex;
}

public sealed class Profile
{
    public int Id { get; set; }
    public string Name { get; set; } = "";

    /// <summary>Birth wall-clock time at the birth place.</summary>
    public DateTime BirthLocal { get; set; }
    /// <summary>UTC offset in effect at the birth moment (minutes). Explicit because historical DST data can be wrong.</summary>
    public int BirthUtcOffsetMinutes { get; set; }
    public bool BirthTimeKnown { get; set; } = true;
    public string BirthPlace { get; set; } = "";
    public double BirthLatitude { get; set; }
    public double BirthLongitude { get; set; }
    public string? BirthTimeZone { get; set; }

    /// <summary>Where the person lives now (photoperiod, weather).</summary>
    public string CurrentPlace { get; set; } = "";
    public double CurrentLatitude { get; set; }
    public double CurrentLongitude { get; set; }
    public string? CurrentTimeZone { get; set; }

    public string HouseSystem { get; set; } = "Placidus";
    /// <summary>Sex at birth (<see cref="Sexes"/>). Required on save; null only on profiles older than the field (never guessed).</summary>
    public string? Sex { get; set; }
    /// <summary>Who owns the profile. Null on a self-hosted instance (one implicit owner); an account id on a public one.</summary>
    public string? OwnerId { get; set; }
    /// <summary>Preferred locale ("it").</summary>
    public string Language { get; set; } = "it";
    /// <summary>Active schools (rule set ids), comma-separated. Stored so journal correlations stay reproducible.</summary>
    public string Schools { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }

    public IReadOnlyList<string> SchoolIds =>
        Schools.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public DateTimeOffset BirthUtc => new DateTimeOffset(
        DateTime.SpecifyKind(BirthLocal, DateTimeKind.Unspecified),
        TimeSpan.FromMinutes(BirthUtcOffsetMinutes)).ToUniversalTime();
}

/// <summary>What belongs to a whole journal day.</summary>
public sealed class JournalDay
{
    public int Id { get; set; }
    public int ProfileId { get; set; }
    public DateOnly Date { get; set; }
    /// <summary>Local time a malaise began that day (decumbiture, Culpeper): the onset of an illness episode.</summary>
    public TimeOnly? IllnessOnset { get; set; }
}

/// <summary>Something the person wrote about a day, in their own words.</summary>
public sealed class JournalText
{
    public long Id { get; set; }
    public int ProfileId { get; set; }
    public DateOnly Date { get; set; }
    /// <summary>Local time, when it matters.</summary>
    public TimeOnly? At { get; set; }
    public string Text { get; set; } = "";
    /// <summary>user, mock.</summary>
    public string Source { get; set; } = "user";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ExtractedAt { get; set; }
    public string? ExtractError { get; set; }
}

/// <summary>One value of the vocabulary on a day: read from a text, or given by the person.</summary>
public sealed class JournalObservation
{
    public long Id { get; set; }
    public int ProfileId { get; set; }
    public DateOnly Date { get; set; }
    public long? TextId { get; set; }
    /// <summary>A vocabulary code, a personal one ("x-…"), or "other" (the reader's proposal, in the quote).</summary>
    public string Code { get; set; } = "";
    public double Value { get; set; }
    public TimeOnly? Onset { get; set; }
    public string? Quote { get; set; }
    public double Confidence { get; set; } = 1;
    /// <summary>llm, user, chip, implied (silent in a long text), mock.</summary>
    public string Source { get; set; } = "";
    /// <summary>proposed, edited, rejected.</summary>
    public string Status { get; set; } = "proposed";
    public string ExtractorVersion { get; set; } = "";
}

/// <summary>A parameter the person added to their own vocabulary.</summary>
public sealed class JournalCustom
{
    public int Id { get; set; }
    public int ProfileId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string Scale { get; set; } = "level";
}

/// <summary>A suggestion made before its window ("possible headache"), scored after it.</summary>
public sealed class JournalPrediction
{
    public long Id { get; set; }
    public int ProfileId { get; set; }
    public string CorrespondenceId { get; set; } = "";
    public string EventKey { get; set; } = "";
    public string Code { get; set; } = "";
    public DateOnly From { get; set; }
    public DateOnly To { get; set; }
    public string Level { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? FirstShownAt { get; set; }
    public string? Outcome { get; set; }
    public bool Mock { get; set; }
}

/// <summary>
/// A signal sample kept from a source whose feed has a short memory (Schumann 24 h, NOAA solar wind 24 h), so history
/// builds up for the timeline, the correlations and, one day, the calibration ritual. Global sources only (no place).
/// </summary>
public sealed class StoredSample
{
    public long Id { get; set; }
    public string Source { get; set; } = "";
    /// <summary>"lat,lon" (2 decimals) for local feeds, empty for global ones.</summary>
    public string Place { get; set; } = "";
    public string Key { get; set; } = "";
    public string Kind { get; set; } = "";
    /// <summary>UTC instant, stored as Unix seconds so SQLite orders and filters it correctly.</summary>
    public long At { get; set; }
    public double Intensity { get; set; }
    public double? Value { get; set; }
    public string? Unit { get; set; }
    public string TagsJson { get; set; } = "{}";
    public string Label { get; set; } = "";
    public string Detail { get; set; } = "";
}

/// <summary>
/// A reading as it was predicted: stored the first time a window touching a day was computed, so the journal can test
/// predictions made before the day (a reading counts only for journal days after <see cref="CreatedAt"/>).
/// </summary>
public sealed class ReadingSnapshot : Dendera.Core.Events.IMatchable
{
    public long Id { get; set; }
    public int ProfileId { get; set; }
    public string EventId { get; set; } = "";
    public string RuleKey { get; set; } = "";
    public string SubjectKey { get; set; } = "";
    public string School { get; set; } = "";
    /// <summary>Version of the school file the reading came from.</summary>
    public string RuleVersion { get; set; } = "";
    public DateTimeOffset Start { get; set; }
    public DateTimeOffset End { get; set; }
    public string Valence { get; set; } = "";
    /// <summary>Body nodes, comma-separated.</summary>
    public string Zones { get; set; } = "";
    public double Weight { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Something the narrator writes about (a day, a week, a story, an event…): its texts are the versions.</summary>
public sealed class Narration
{
    public long Id { get; set; }
    public int ProfileId { get; set; }
    /// <summary>day, week, month, year, chapter, self, story, event, suggestions.</summary>
    public string Kind { get; set; } = "";
    /// <summary>The date (yyyy-MM-dd) of a day or of the Monday of a week, a story id, an event key…</summary>
    public string Subject { get; set; } = "";
    public string Language { get; set; } = "it";
}

/// <summary>One text of a <see cref="Narration"/>. Append only: a new one never replaces the old.</summary>
public sealed class NarrationVersion
{
    public long Id { get; set; }
    public long NarrationId { get; set; }
    public int Number { get; set; }
    /// <summary>first, refresh (it was out of date), manual, mock.</summary>
    public string Trigger { get; set; } = "";
    public string Model { get; set; } = "";
    /// <summary>Hash of the prompt files it was written with.</summary>
    public string PromptVersion { get; set; } = "";
    /// <summary>The structured answer (paragraphs with their citations).</summary>
    public string Json { get; set; } = "";
    /// <summary>The events told (<see cref="Dendera.Core.Events.ToldEvent"/>), to say later what changed.</summary>
    public string InputsJson { get; set; } = "[]";
    /// <summary>The schools and the person's fingerprint when it was written.</summary>
    public string ContextJson { get; set; } = "{}";
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>A request to the model, as sent and as answered (debug, <c>Dendera:LlmLog</c>).</summary>
public sealed class LlmCall
{
    public long Id { get; set; }
    /// <summary>What it was for ("day 2026-11-29", "journal 12").</summary>
    public string Purpose { get; set; } = "";
    public string Endpoint { get; set; } = "";
    public string Model { get; set; } = "";
    /// <summary>running, done, failed, cancelled, interrupted.</summary>
    public string Status { get; set; } = "";
    public int? Http { get; set; }
    /// <summary>The exact bodies. The key is a header: it is not here.</summary>
    public string Request { get; set; } = "";
    public string? Response { get; set; }
    public string? Error { get; set; }
    public int? PromptTokens { get; set; }
    public int? CompletionTokens { get; set; }
    /// <summary>In dollars, as the provider says; null when it does not.</summary>
    public double? Cost { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
}

/// <summary>A long story already met: it keeps its id while the window moves over its members.</summary>
public sealed class Story
{
    public string Id { get; set; } = "";
    public int ProfileId { get; set; }
    /// <summary>The bodies it is about, comma-separated.</summary>
    public string Bodies { get; set; } = "";
    public string MembersJson { get; set; } = "[]";
    public DateTimeOffset Start { get; set; }
    public DateTimeOffset End { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>Instance settings (narrator endpoint, model, encrypted key…), key → value.</summary>
public sealed class AppSetting
{
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
}

/// <summary>A day of an archived feed already stored (it is final: never fetched again).</summary>
public sealed class SampleDay
{
    public string Source { get; set; } = "";
    public string Place { get; set; } = "";
    public DateOnly Day { get; set; }
    public DateTimeOffset FetchedAt { get; set; }
}

/// <summary>A heavy result kept as JSON (a year of timeline, themes, frequency tables) until it expires.</summary>
public sealed class CachedView
{
    public string Key { get; set; } = "";
    public string Json { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}

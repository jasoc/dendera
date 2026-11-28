using Microsoft.EntityFrameworkCore;

namespace Dendera.Api.Data;

public sealed class DenderaDb(DbContextOptions<DenderaDb> options) : DbContext(options)
{
    public DbSet<Profile> Profiles => Set<Profile>();
    public DbSet<JournalDay> Journal => Set<JournalDay>();
    public DbSet<StoredSample> Samples => Set<StoredSample>();
    public DbSet<ReadingSnapshot> Readings => Set<ReadingSnapshot>();
    public DbSet<Narration> Narrations => Set<Narration>();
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
            e.Property(n => n.PayloadHash).HasMaxLength(64);
            e.Property(n => n.Model).HasMaxLength(200);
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
            e.Property(j => j.Notes).HasMaxLength(4000);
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

/// <summary>One journal day. Metrics are 1..5, null when not recorded.</summary>
public sealed class JournalDay
{
    public int Id { get; set; }
    public int ProfileId { get; set; }
    public DateOnly Date { get; set; }
    public int? Energy { get; set; }
    public int? Mood { get; set; }
    public int? Sleep { get; set; }
    public int? Focus { get; set; }
    public int? Stress { get; set; }
    public int? Gut { get; set; }
    public int? Head { get; set; }
    public int? Body { get; set; }
    public string? Notes { get; set; }
    /// <summary>Local time a malaise began that day (decumbiture, Culpeper): the onset of an illness episode.</summary>
    public TimeOnly? IllnessOnset { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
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
public sealed class ReadingSnapshot
{
    public long Id { get; set; }
    public int ProfileId { get; set; }
    public string EventId { get; set; } = "";
    public string RuleKey { get; set; } = "";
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

/// <summary>A text written by the LLM narrator (an event's description or a day's glance), cached.</summary>
public sealed class Narration
{
    public long Id { get; set; }
    public int ProfileId { get; set; }
    /// <summary>"glance" or "event".</summary>
    public string Kind { get; set; } = "";
    /// <summary>The date (yyyy-MM-dd) of a glance, or the event id.</summary>
    public string Subject { get; set; } = "";
    public string Language { get; set; } = "it";
    /// <summary>Hash of the payload it was written from: a changed payload makes it stale.</summary>
    public string PayloadHash { get; set; } = "";
    public string Model { get; set; } = "";
    /// <summary>The structured answer (JSON: paragraphs with their citations).</summary>
    public string Json { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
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

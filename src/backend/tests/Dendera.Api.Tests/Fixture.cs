using System.Net;
using System.Text;
using System.Text.Json;
using Dendera.Api.Data;
using Dendera.Api.Services;
using Dendera.Core.Astro;
using Dendera.Core.Signals;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Dendera.Api.Tests;

public sealed class FakeClock(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;
    public override DateTimeOffset GetUtcNow() => Now;
}

/// <summary>The model's endpoint: counts the calls and answers what the test says. Nothing leaves the process.</summary>
public sealed class FakeLlm : HttpMessageHandler
{
    private int _calls;
    public int Calls => _calls;
    public Func<string, string> Answer { get; set; } = _ => "{}";
    public List<string> Requests { get; } = [];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        Interlocked.Increment(ref _calls);
        var body = await request.Content!.ReadAsStringAsync(ct);
        lock (Requests) Requests.Add(body);
        await Task.Delay(20, ct);
        var content = JsonSerializer.Serialize(new { choices = new[] { new { message = new { content = Answer(body) } } } });
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(content, Encoding.UTF8, "application/json") };
    }
}


/// <summary>The services of the API on an in-memory database, with a fake clock and a fake model.</summary>
public sealed class Fixture : IDisposable
{
    private readonly SqliteConnection _connection = new("Data Source=file:" + Guid.NewGuid().ToString("N") + "?mode=memory&cache=shared");
    public FakeClock Clock { get; } = new(new DateTimeOffset(2026, 11, 29, 9, 0, 0, TimeSpan.Zero));
    public FakeLlm Llm { get; } = new();
    public ServiceProvider Services { get; }

    public Fixture(Action<IServiceCollection>? more = null)
    {
        _connection.Open();
        var s = new ServiceCollection();
        s.AddLogging(b => b.SetMinimumLevel(LogLevel.Error));
        s.AddDbContext<DenderaDb>(o => o.UseSqlite(_connection.ConnectionString));
        s.AddSingleton<TimeProvider>(Clock);
        s.AddSingleton<IEphemeris, AstronomyEngineEphemeris>();
        s.AddSingleton<ISignalProvider, EphemerisProvider>();
        s.AddSingleton(sp => new ContentStore(Path.Combine(AppContext.BaseDirectory, "rules"), Path.Combine(AppContext.BaseDirectory, "locales"),
            Path.Combine(AppContext.BaseDirectory, "journal"),
            Dendera.Core.Tests.Influences.All, sp.GetRequiredService<ILogger<ContentStore>>()));
        s.AddSingleton<InfluenceStatusBoard>();
        s.AddSingleton<ProfileContextFactory>();
        s.AddSingleton<ViewCache>();
        s.AddSingleton<NarrationLocks>();
        s.AddDataProtection().UseEphemeralDataProtectionProvider();
        s.AddHttpClient(LlmClient.HttpClient).ConfigurePrimaryHttpMessageHandler(() => Llm);
        s.AddSingleton<FrequencyService>();
        s.AddSingleton<SpanService>();
        s.AddScoped<SignalHub>();
        s.AddScoped<TimelineService>();
        s.AddScoped<ThemeService>();
        s.AddScoped<PersonService>();
        s.AddScoped<GlanceService>();
        s.AddSingleton<Microsoft.Extensions.Configuration.IConfiguration>(new Microsoft.Extensions.Configuration.ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Dendera:LlmLog"] = "true" }).Build());
        s.AddSingleton<LlmLog>();
        s.AddScoped<LlmProgress>();
        s.AddSingleton<NarrationJobs>();
        s.AddScoped<LlmClient>();
        s.AddScoped<JournalService>();
        s.AddScoped<CorrespondenceService>();
        s.AddScoped<JournalReader>();
        s.AddSingleton<JournalReadQueue>();
        s.AddScoped<NarrationStore>();
        s.AddScoped<NarrationWriter>();
        more?.Invoke(s);
        Services = s.BuildServiceProvider();
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DenderaDb>();
        db.Database.Migrate();
        db.Profiles.Add(new Profile
        {
            Name = "Prova", BirthLocal = new DateTime(1990, 5, 4, 10, 20, 0), BirthUtcOffsetMinutes = 120, BirthLatitude = 40.8, BirthLongitude = 14.2,
            CurrentLatitude = 40.8, CurrentLongitude = 14.2, CurrentTimeZone = "Europe/Rome", Sex = Sexes.Female, Schools = "traditional-astrology,biometeorology",
        });
        db.SaveChanges();
        scope.ServiceProvider.GetRequiredService<LlmClient>()
            .SaveAsync(new NarratorSettingsInput("http://llm.test/v1", "fake", "not-a-key", null, null), default).GetAwaiter().GetResult();
    }

    public async Task<T> In<T>(Func<IServiceProvider, Task<T>> run)
    {
        using var scope = Services.CreateScope();
        return await run(scope.ServiceProvider);
    }

    public Profile Profile() => In(sp => Task.FromResult(sp.GetRequiredService<DenderaDb>().Profiles.AsNoTracking().First())).Result;

    public void Dispose()
    {
        Services.Dispose();
        _connection.Dispose();
    }
}

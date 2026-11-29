using System.Text.Json.Serialization;
using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Api.Services;
using Dendera.Core.Astro;
using Dendera.Core.Signals;
using Dendera.Sources;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
var services = builder.Services;

services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.SerializerOptions.NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals;
    o.SerializerOptions.Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping;
});

services.AddDbContext<DenderaDb>(o =>
    o.UseSqlite(builder.Configuration.GetConnectionString("Dendera") ?? "Data Source=dendera.db"));

services.AddMemoryCache();
services.AddSingleton(TimeProvider.System);

// Core (pure)
services.AddSingleton<IEphemeris, AstronomyEngineEphemeris>();
// Rules and texts: rules/ (observatory + schools, with their <name>.<lang>.json texts) and locales/<lang>/.
services.AddSingleton(sp => new ContentStore(
    Path.Combine(AppContext.BaseDirectory, builder.Configuration["Dendera:RulesDirectory"] ?? "rules"),
    Path.Combine(AppContext.BaseDirectory, builder.Configuration["Dendera:LocalesDirectory"] ?? "locales"),
    Path.Combine(AppContext.BaseDirectory, "journal"),
    sp.GetServices<ISignalProvider>().Select(p => p.Info),
    sp.GetRequiredService<ILogger<ContentStore>>()));
services.AddSingleton<InfluenceStatusBoard>();
services.AddSingleton<ProfileContextFactory>();
services.AddSingleton<FrequencyService>();
services.AddSingleton<OwnerScope>();
services.AddScoped<SignalHub>();
services.AddScoped<TimelineService>();
services.AddSingleton<SpanService>();
services.AddSingleton<NarrationLocks>();
services.AddSingleton<LlmLog>();
services.AddScoped<LlmProgress>();
services.AddSingleton<NarrationJobs>();
services.AddScoped<LlmClient>();
services.AddScoped<JournalService>();
services.AddScoped<CorrespondenceService>();
services.AddSingleton<JournalReadQueue>();
services.AddHostedService<JournalReaderWorker>();
services.AddScoped<JournalReader>();
services.AddScoped<DevMock>();
services.AddScoped<NarrationStore>();
services.AddScoped<NarrationWriter>();
services.AddScoped<GlanceService>();
services.AddScoped<ThemeService>();
services.AddScoped<PersonService>();
if (builder.Configuration.GetValue("Dendera:NarratorAuto", true)) services.AddHostedService<NarratorScheduler>();
// A failing background job (narrator, sample collector) must never take the API down.
services.Configure<HostOptions>(o => o.BackgroundServiceExceptionBehavior = BackgroundServiceExceptionBehavior.Ignore);
services.AddHttpClient(LlmClient.HttpClient, c => c.Timeout = TimeSpan.FromMinutes(10));
// The narrator's API key is encrypted at rest; the keys live next to the database (a volume in the container).
services.AddDataProtection()
    .SetApplicationName("Dendera")
    .PersistKeysToFileSystem(new DirectoryInfo(builder.Configuration["Dendera:KeysDirectory"] ?? "keys"));

// Influences: register every ISignalProvider here (pure ones from the Core, impure ones from Dendera.Sources).
services.AddSingleton<ISignalProvider, EphemerisProvider>();
services.AddSingleton<ISignalProvider, TcmCalendarProvider>();
services.AddSingleton<ISignalProvider, HumanDesignProvider>();
services.AddSingleton<ISignalProvider, PlanetaryHoursProvider>();
services.AddSingleton<ISignalProvider, LunarStationsProvider>();
services.AddSingleton<ISignalProvider, LifeTimesProvider>();
services.AddSingleton<ISignalProvider, DecumbitureProvider>();
const string userAgent = "Dendera/0.1 (self-hosted)";
services.AddHttpClient<GfzKpProvider>(c =>
{
    c.BaseAddress = new Uri(GfzKpProvider.BaseUrl);
    c.Timeout = TimeSpan.FromSeconds(20);
    c.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);
});
services.AddHttpClient(OpenMeteoWeatherProvider.ForecastClient, c =>
{
    c.BaseAddress = new Uri("https://api.open-meteo.com/");
    c.Timeout = TimeSpan.FromSeconds(20);
});
services.AddHttpClient(OpenMeteoWeatherProvider.ArchiveClient, c =>
{
    c.BaseAddress = new Uri("https://archive-api.open-meteo.com/");
    c.Timeout = TimeSpan.FromSeconds(30);
});
services.AddHttpClient<OpenMeteoGeocoder>(c =>
{
    c.BaseAddress = new Uri(OpenMeteoGeocoder.BaseUrl);
    c.Timeout = TimeSpan.FromSeconds(15);
});
services.AddHttpClient<SchumannProvider>(c =>
{
    c.BaseAddress = new Uri(SchumannProvider.BaseUrl);
    c.Timeout = TimeSpan.FromSeconds(15);
    c.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);
});
services.AddHttpClient<NoaaSpaceWeatherProvider>(c =>
{
    c.BaseAddress = new Uri(NoaaSpaceWeatherProvider.BaseUrl);
    c.Timeout = TimeSpan.FromSeconds(30);
    c.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);
});
services.AddHttpClient(OpenMeteoAirQualityProvider.Client, c =>
{
    c.BaseAddress = new Uri("https://air-quality-api.open-meteo.com/");
    c.Timeout = TimeSpan.FromSeconds(20);
});
// Feeds with an archive: store-first (a past day is fetched once and kept in SQLite, within the retention).
services.AddTransient<OpenMeteoWeatherProvider>();
services.AddTransient<OpenMeteoAirQualityProvider>();
ISignalProvider Archived<T>(IServiceProvider sp) where T : ISignalProvider => new ArchivedProvider(sp.GetRequiredService<T>(),
    sp.GetRequiredService<IServiceScopeFactory>(), sp.GetRequiredService<TimeProvider>(), sp.GetRequiredService<ILogger<ArchivedProvider>>());
services.AddTransient(Archived<GfzKpProvider>);
services.AddTransient(Archived<OpenMeteoWeatherProvider>);
services.AddTransient(Archived<OpenMeteoAirQualityProvider>);
services.AddSingleton<ViewCache>();
services.AddHostedService<RetentionService>();
// Feeds with a 24-hour memory: wrapped so every sample is kept in SQLite (history), collected hourly in background.
services.AddTransient<ISignalProvider>(sp => new PersistentProvider(sp.GetRequiredService<SchumannProvider>(),
    sp.GetRequiredService<IServiceScopeFactory>(), sp.GetRequiredService<ILogger<PersistentProvider>>()));
services.AddTransient<ISignalProvider>(sp => new PersistentProvider(sp.GetRequiredService<NoaaSpaceWeatherProvider>(),
    sp.GetRequiredService<IServiceScopeFactory>(), sp.GetRequiredService<ILogger<PersistentProvider>>()));
services.AddHostedService<SampleCollector>();

services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:4200").AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    scope.ServiceProvider.GetRequiredService<DenderaDb>().Database.Migrate();
    _ = scope.ServiceProvider.GetRequiredService<ContentStore>(); // fail fast on broken rule files or missing texts
    await scope.ServiceProvider.GetRequiredService<LlmLog>().CloseOrphansAsync();
}

app.UseCors();
app.MapDenderaApi();
app.MapJournalApi();
if (app.Environment.IsDevelopment())
{
    app.MapDevMock();
    app.MapLlmLog();
}

// Serve the built Angular app (src/frontend → wwwroot) when present, for single-process self-hosting.
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    // The PWA manifest needs its own type; the service worker must never be cached by the browser.
    ContentTypeProvider = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider
    {
        Mappings = { [".webmanifest"] = "application/manifest+json" },
    },
    OnPrepareResponse = ctx =>
    {
        if (ctx.File.Name is "sw.js" or "index.html") ctx.Context.Response.Headers.CacheControl = "no-cache";
    },
});
app.MapFallbackToFile("index.html");

app.Run();
return 0;

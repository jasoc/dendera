using Dendera.Api.Data;
using Dendera.Api.Endpoints;
using Dendera.Core.Astro;
using Dendera.Core.Events;
using Dendera.Core.Signals;

namespace Dendera.Api.Services;

/// <summary>
/// Everything known about a person at birth, for the personal glance: the natal chart, the Human Design chart, every
/// signal of the moment of birth and what each school (all of them, whatever the person switched on) reads in it.
/// Each piece has an id the narrator can cite.
/// </summary>
public sealed class PersonService(ProfileContextFactory factory, IEnumerable<ISignalProvider> providers, IEphemeris ephemeris, ContentStore content)
{
    private const int ReadingsPerSchool = 16;
    /// <summary>Kinds that say nothing at birth (a chart against itself, a life still to come).</summary>
    private static readonly HashSet<string> Silent = [SignalKinds.TransitAspect, SignalKinds.RetrogradeCount, SignalKinds.Photoperiod, SignalKinds.IllnessDay, SignalKinds.DecumbitureMoon];

    public async Task<(object Data, IReadOnlySet<string> Ids)> PortraitAsync(Profile p, ViewBuilder views, CancellationToken ct)
    {
        var ids = new HashSet<string>();
        string Id(string id) { ids.Add(id); return id; }
        var l = views.L;
        var ctx = factory.Create(p, content.Book.Schools.Select(s => s.Id));
        var birth = p.BirthUtc;

        var signals = new List<Signal>();
        var query = new SignalQuery(birth, birth, p.BirthLatitude, p.BirthLongitude, ctx.Natal, TimeSpan.Zero);
        foreach (var pr in providers.Where(x => x.SampleValidity == TimeSpan.Zero))
            signals.AddRange((await pr.GetAsync(query, ct)).Where(s => !Silent.Contains(s.Kind)));
        // Without the hour, what depends on it would be invented.
        if (!p.BirthTimeKnown) signals.RemoveAll(s => s.Kind is SignalKinds.OrganClock or SignalKinds.PlanetaryHour or SignalKinds.SolarHour or SignalKinds.DayPhase);
        var readings = EventSession.Run(ctx.Rules, ctx.Schools, TimeSpan.FromHours(1), [(birth, (IReadOnlyList<Signal>)signals)])
            .Where(e => e.Family == EventFamilies.Reading).ToLookup(e => e.Owner);

        var hd = HumanDesign.Compute(ephemeris, birth);
        var type = HumanDesignType.Of(hd);
        object Activations(IReadOnlyList<HumanDesign.Activation> list) => list.Select(a => new { body = views.Name(a.Body), gate = a.Gate, line = a.Line, center = views.Name(HumanDesign.CenterOf(a.Gate)) });

        var data = new
        {
            birthTimeKnown = p.BirthTimeKnown,
            natal = ctx.Natal.Points.Where(x => p.BirthTimeKnown || x.Id is not (Bodies.Ascendant or Bodies.Midheaven))
                .Select(x => new { id = Id($"natal:{x.Id}"), name = views.Name(x.Id), x.Position, house = p.BirthTimeKnown ? x.House : (int?)null, x.Retrograde }),
            humanDesign = new
            {
                id = Id("hd:chart"), type.Type, type.Authority, type.Profile, type.Definition, incarnationCross = type.Cross,
                definedCenters = hd.DefinedCenters.Select(views.Name), openCenters = HumanDesign.Centers.Keys.Where(c => !hd.DefinedCenters.Contains(c)).Select(views.Name),
                channels = hd.DefinedChannels.Select(c => $"{c.A}-{c.B}"), conscious = Activations(hd.Personality), unconscious = Activations(hd.Design),
            },
            atBirth = signals.Where(s => s.Kind != SignalKinds.Placement && s.Kind != SignalKinds.HdGate).OrderBy(s => s.Kind)
                .Select(s => { var v = views.Signal(s); return new { kind = l.TryT($"kind.{s.Kind}") ?? s.Kind, what = v.Label, detail = v.Detail }; }),
            schools = content.Book.Schools.Select(s => new
            {
                id = Id($"school:{s.Id}"), name = l.T($"school.{s.Id}.name"), tradition = l.T($"school.{s.Id}.tradition"),
                beliefs = l.T($"school.{s.Id}.description"),
                readsAtBirth = readings[s.Id].OrderByDescending(e => e.Weight).DistinctBy(e => (e.Rule, e.SubjectKey)).Take(ReadingsPerSchool).Select(e =>
                {
                    var v = views.Event(e);
                    return new { what = v.Title, meaning = v.Name, background = v.Why, tone = v.ValenceLabel, where = v.Zones.Select(z => l.TryT($"body.{z}.name") ?? z) };
                }),
            }),
        };
        // Evaluate now: the ids are collected while the data is built.
        return (System.Text.Json.JsonSerializer.SerializeToNode(data, Json.Options)!, ids);
    }
}

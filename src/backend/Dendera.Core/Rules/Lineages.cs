namespace Dendera.Core.Rules;

/// <summary>A family of traditions. Schools of the same lineage, or that borrow from each other, are not independent.</summary>
/// <remarks>Name and description in the locale bundle: <c>lineage.{Id}.name|description</c>.</remarks>
public sealed record Lineage(string Id);

/// <summary>
/// The lineages a school can declare (<see cref="Events.School.Lineage"/>, <see cref="Events.School.Parents"/>). Agreement on a
/// node between schools of independent lineages is a real crossing of sources; agreement inside one lineage is one
/// idea counted more than once.
/// </summary>
public static class Lineages
{
    public static readonly IReadOnlyList<Lineage> All =
    [
        new("western-astrology"),
        new("galenic"),
        new("chinese-classics"),
        new("vedic"),
        new("tantra"),
        new("hermetic"),
        new("anthroposophy"),
        new("human-design"),
        new("modern-science"),
    ];

    private static readonly Dictionary<string, Lineage> ById = All.ToDictionary(l => l.Id);

    public static bool IsKnown(string id) => ById.ContainsKey(id);

    public static Lineage Of(string id) => ById[id];

    /// <summary>Two schools are independent when their lineages differ and neither borrows from the other's.</summary>
    public static bool Independent(Events.School a, Events.School b) =>
        a.Lineage != b.Lineage && !a.Parents.Contains(b.Lineage) && !b.Parents.Contains(a.Lineage);
}

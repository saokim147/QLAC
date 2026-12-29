namespace QLAC.BuildingBlocks.Auth;

public sealed class UnitTree(IReadOnlyDictionary<long, long?> parents)
{
    public static UnitTree Empty { get; } = new(new Dictionary<long, long?>());

    public IEnumerable<long> Ids => parents.Keys.Order();

    public bool Contains(long unitId) => parents.ContainsKey(unitId);

    public long? ParentOf(long unitId) => parents.GetValueOrDefault(unitId);

    public bool IsDirectSuperior(long superiorId, long subordinateId) =>
        parents.TryGetValue(subordinateId, out var parentId) && parentId == superiorId;

    public bool IsWithin(long unitId, long? ownerId)
    {
        for (long? current = unitId; current is { } id; current = parents.GetValueOrDefault(id))
        {
            if (id == ownerId)
            {
                return true;
            }
        }

        return false;
    }

    public long[] GetSubtree(long unitId) => [.. Ids.Where(id => IsWithin(id, unitId))];
}

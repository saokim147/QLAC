using Microsoft.EntityFrameworkCore;

namespace QLAC.Server.Modules.Custody.Data;

internal sealed class CustodianHierarchy
{
    private readonly Dictionary<long, long?> _parents;

    private CustodianHierarchy(Dictionary<long, long?> parents) => _parents = parents;

    public static async Task<CustodianHierarchy> LoadAsync(CustodyDbContext db, CancellationToken ct) =>
        new(await db.Custodians.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.ParentId, ct));

    public bool Contains(long custodianId) => _parents.ContainsKey(custodianId);

    public bool IsDirectSuperior(long superiorId, long subordinateId) =>
        _parents.TryGetValue(subordinateId, out var parentId) && parentId == superiorId;

    public bool IsWithin(long custodianId, long? ownerId)
    {
        for (long? current = custodianId; current is { } id; current = _parents.GetValueOrDefault(id))
        {
            if (id == ownerId)
            {
                return true;
            }
        }

        return false;
    }

    public bool IsWithinAny(long custodianId, IReadOnlySet<long> ownerIds) =>
        ownerIds.Any(ownerId => IsWithin(custodianId, ownerId));

    public long[] GetSubtree(long custodianId) =>
        [.. _parents.Keys.Where(id => IsWithin(id, custodianId)).Order()];
}

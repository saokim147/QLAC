using Microsoft.EntityFrameworkCore;

namespace QLAC.Server.Modules.Custody.Data;

/// <summary>Who is above whom, as read from the database when it was loaded.</summary>
internal sealed class CustodianHierarchy
{
    private readonly Dictionary<long, long?> _parents;

    private CustodianHierarchy(Dictionary<long, long?> parents) => _parents = parents;

    public static async Task<CustodianHierarchy> LoadAsync(CustodyDbContext db, CancellationToken ct) =>
        new(await db.Custodians.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.ParentId, ct));

    public bool Contains(long custodianId) => _parents.ContainsKey(custodianId);

    public bool IsDirectSuperior(long superiorId, long subordinateId) =>
        _parents.TryGetValue(subordinateId, out var parentId) && parentId == superiorId;

    /// <summary>Whether a custodian is the owner unit or anywhere below it.</summary>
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
}

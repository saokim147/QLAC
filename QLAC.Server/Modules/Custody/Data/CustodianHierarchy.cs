using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Modules.Custody.Data;

internal static class CustodianHierarchy
{
    public static async Task<UnitTree> LoadAsync(CustodyDbContext db, CancellationToken ct) =>
        new(await db.Custodians.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.ParentId, ct));
}

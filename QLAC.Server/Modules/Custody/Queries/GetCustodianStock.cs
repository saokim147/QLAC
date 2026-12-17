using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record CustodianStock(
    long CustodianId,
    SerialHolding[] SerialHoldings,
    QuantityBalance[] QuantityBalances);

public sealed record GetCustodianStock(long CustodianId);

public static class GetCustodianStockHandler
{
    public static async Task<CustodianStock> Handle(
        GetCustodianStock query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded || !actor.CanAccessCustodian(query.CustodianId))
        {
            throw new ForbiddenAccessException("You can only view stock for your assigned custodian.");
        }
        var holdings = await db.SerialHoldings.AsNoTracking()
            .Where(h => h.CustodianId == query.CustodianId)
            .OrderBy(h => h.TemplateId)
            .ThenBy(h => h.SeqFrom)
            .ToArrayAsync(ct);

        var balances = await db.QuantityBalances.AsNoTracking()
            .Where(b => b.CustodianId == query.CustodianId)
            .OrderBy(b => b.TemplateId)
            .ToArrayAsync(ct);

        return new CustodianStock(query.CustodianId, holdings, balances);
    }
}

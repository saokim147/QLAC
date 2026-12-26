using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListStockReceipts;

public static class ListStockReceiptsHandler
{
    public static Task<StockReceipt[]> Handle(
        ListStockReceipts _,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view stock receipts.");
        }

        IQueryable<StockReceipt> receipts = db.StockReceipts.AsNoTracking().Include(r => r.Lines);
        if (!actor.ViewsAllCustodians)
        {
            var visibleIds = actor.ViewableCustodianIds;
            receipts = receipts.Where(r => visibleIds.Contains(r.ReceivingCustodianId));
        }

        return receipts.OrderBy(r => r.Id).ToArrayAsync(ct);
    }
}

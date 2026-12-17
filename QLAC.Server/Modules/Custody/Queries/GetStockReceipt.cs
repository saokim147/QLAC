using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetStockReceipt(long Id);

public static class GetStockReceiptHandler
{
    public static async Task<StockReceipt?> Handle(
        GetStockReceipt query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view stock receipts.");
        }

        var receipt = await db.StockReceipts.AsNoTracking()
            .Include(r => r.Lines)
            .SingleOrDefaultAsync(r => r.Id == query.Id, ct);

        if (receipt is not null && !actor.CanAccessCustodian(receipt.ReceivingCustodianId))
        {
            throw new ForbiddenAccessException("You can only view stock receipts for your assigned custodian.");
        }

        return receipt;
    }
}

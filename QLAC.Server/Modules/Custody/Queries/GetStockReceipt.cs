using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetStockReceipt(long Id);

public static class GetStockReceiptHandler
{
    public static Task<StockReceipt?> Handle(
        GetStockReceipt query,
        CustodyDbContext db,
        CancellationToken ct) =>
        db.StockReceipts.AsNoTracking()
            .Include(r => r.Lines)
            .SingleOrDefaultAsync(r => r.Id == query.Id, ct);
}

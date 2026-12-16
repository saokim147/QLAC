using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListStockReceipts;

public static class ListStockReceiptsHandler
{
    public static Task<StockReceipt[]> Handle(
        ListStockReceipts _,
        CustodyDbContext db,
        CancellationToken ct) =>
        db.StockReceipts.AsNoTracking()
            .Include(r => r.Lines)
            .OrderBy(r => r.Id)
            .ToArrayAsync(ct);
}

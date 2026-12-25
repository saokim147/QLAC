using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record CheckPrintBatchStockReceived(long PrintBatchId);

public static class CheckPrintBatchStockReceivedHandler
{
    public static Task<bool> Handle(
        CheckPrintBatchStockReceived query,
        CustodyDbContext db,
        CancellationToken ct) =>
        db.StockReceiptLines.AsNoTracking().AnyAsync(x => x.PrintBatchId == query.PrintBatchId, ct);
}

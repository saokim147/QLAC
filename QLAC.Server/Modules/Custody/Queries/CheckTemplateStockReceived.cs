using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record CheckTemplateStockReceived(long TemplateId);

public static class CheckTemplateStockReceivedHandler
{
    public static Task<bool> Handle(
        CheckTemplateStockReceived query,
        CustodyDbContext db,
        CancellationToken ct) =>
        db.StockReceiptLines.AsNoTracking().AnyAsync(x => x.TemplateId == query.TemplateId, ct);
}

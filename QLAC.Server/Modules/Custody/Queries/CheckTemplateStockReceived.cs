using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

/// <summary>Whether any stock of a template was ever received; asked by the Catalog module.</summary>
public sealed record CheckTemplateStockReceived(long TemplateId);

public static class CheckTemplateStockReceivedHandler
{
    public static Task<bool> Handle(
        CheckTemplateStockReceived query,
        CustodyDbContext db,
        CancellationToken ct) =>
        db.StockReceiptLines.AsNoTracking().AnyAsync(x => x.TemplateId == query.TemplateId, ct);
}

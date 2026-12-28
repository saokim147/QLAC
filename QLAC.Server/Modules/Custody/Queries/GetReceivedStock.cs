using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetReceivedStock(long[] PrintBatchIds, long[] SerializedTemplateIds);

public sealed record ReceivedBatchQuantity(long PrintBatchId, long Quantity);

public sealed record ReceivedSerialRange(long TemplateId, long SeqFrom, long SeqTo);

public sealed record ReceivedStock(ReceivedBatchQuantity[] Quantities, ReceivedSerialRange[] SerialRanges);

public static class GetReceivedStockHandler
{
    public static async Task<ReceivedStock> Handle(GetReceivedStock query, CustodyDbContext db, CancellationToken ct)
    {
        var lines = db.StockReceiptLines.AsNoTracking();
        var quantities = await lines
            .Where(l => l.PrintBatchId != null && query.PrintBatchIds.Contains(l.PrintBatchId.Value))
            .GroupBy(l => l.PrintBatchId!.Value)
            .Select(g => new ReceivedBatchQuantity(g.Key, g.Sum(l => (long)l.Quantity)))
            .ToArrayAsync(ct);
        var ranges = await lines
            .Where(l => query.SerializedTemplateIds.Contains(l.TemplateId) && l.SeqFrom != null && l.SeqTo != null)
            .Select(l => new ReceivedSerialRange(l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value))
            .ToArrayAsync(ct);
        return new ReceivedStock(quantities, ranges);
    }
}

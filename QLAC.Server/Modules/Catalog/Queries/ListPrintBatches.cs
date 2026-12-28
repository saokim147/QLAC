using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record ListPrintBatches;

public static class ListPrintBatchesHandler
{
    public static async Task<PrintBatch[]> Handle(
        ListPrintBatches _,
        CatalogDbContext db,
        IMessageBus bus,
        CancellationToken ct)
    {
        var batches = await db.PrintBatches.AsNoTracking().OrderBy(x => x.Id).ToArrayAsync(ct);
        await PrintBatchReceivingReader.FillAsync(batches, db, bus, ct);
        return batches;
    }
}

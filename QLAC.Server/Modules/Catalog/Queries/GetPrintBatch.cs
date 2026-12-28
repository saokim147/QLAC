using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record GetPrintBatch(long Id);

public static class GetPrintBatchHandler
{
    public static async Task<PrintBatch?> Handle(
        GetPrintBatch query,
        CatalogDbContext db,
        IMessageBus bus,
        CancellationToken ct)
    {
        var batch = await db.PrintBatches.AsNoTracking().SingleOrDefaultAsync(x => x.Id == query.Id, ct);
        if (batch is not null)
        {
            await PrintBatchReceivingReader.FillAsync([batch], db, bus, ct);
        }

        return batch;
    }
}

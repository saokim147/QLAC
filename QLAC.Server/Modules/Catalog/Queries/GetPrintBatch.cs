using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record GetPrintBatch(long Id);

public static class GetPrintBatchHandler
{
    public static Task<PrintBatch?> Handle(
        GetPrintBatch query,
        CatalogDbContext db,
        CancellationToken ct) =>
        db.PrintBatches.AsNoTracking().SingleOrDefaultAsync(x => x.Id == query.Id, ct);
}

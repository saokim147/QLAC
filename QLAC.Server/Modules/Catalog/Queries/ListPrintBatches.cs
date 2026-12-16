using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record ListPrintBatches;

public static class ListPrintBatchesHandler
{
    public static Task<PrintBatch[]> Handle(
        ListPrintBatches _,
        CatalogDbContext db,
        CancellationToken ct) =>
        db.PrintBatches.AsNoTracking().OrderBy(x => x.Id).ToArrayAsync(ct);
}

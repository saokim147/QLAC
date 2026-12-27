using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record ListPrinters;

public static class ListPrintersHandler
{
    public static Task<Printer[]> Handle(
        ListPrinters _,
        CatalogDbContext db,
        CancellationToken ct) =>
        db.Printers
            .AsNoTracking()
            .OrderBy(x => x.Id)
            .ToArrayAsync(ct);
}

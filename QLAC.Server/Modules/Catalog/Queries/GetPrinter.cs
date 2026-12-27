using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record GetPrinter(long Id);

public static class GetPrinterHandler
{
    public static Task<Printer?> Handle(
        GetPrinter query,
        CatalogDbContext db,
        CancellationToken ct) =>
        db.Printers.AsNoTracking().SingleOrDefaultAsync(x => x.Id == query.Id, ct);
}

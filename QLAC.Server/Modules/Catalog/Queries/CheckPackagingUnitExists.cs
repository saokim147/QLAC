using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record CheckPackagingUnitExists(long Id);

public static class CheckPackagingUnitExistsHandler
{
    public static Task<bool> Handle(
        CheckPackagingUnitExists query,
        CatalogDbContext db,
        CancellationToken ct) =>
        db.PackagingUnits.AsNoTracking().AnyAsync(x => x.Id == query.Id, ct);
}

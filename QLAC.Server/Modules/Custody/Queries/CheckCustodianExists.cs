using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record CheckCustodianExists(long CustodianId);

public static class CheckCustodianExistsHandler
{
    public static Task<bool> Handle(
        CheckCustodianExists query,
        CustodyDbContext db,
        CancellationToken ct) =>
        db.Custodians.AsNoTracking().AnyAsync(x => x.Id == query.CustodianId, ct);
}

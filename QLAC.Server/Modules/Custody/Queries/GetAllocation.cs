using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetAllocation(long Id);

public static class GetAllocationHandler
{
    public static Task<Allocation?> Handle(
        GetAllocation query,
        CustodyDbContext db,
        CancellationToken ct) =>
        db.Allocations.AsNoTracking()
            .Include(a => a.Lines)
            .SingleOrDefaultAsync(a => a.Id == query.Id, ct);
}

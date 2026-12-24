using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetAllocation(long Id);

public static class GetAllocationHandler
{
    public static async Task<Allocation?> Handle(
        GetAllocation query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view allocations.");
        }

        var allocation = await db.Allocations.AsNoTracking()
            .Include(a => a.Lines.OrderBy(l => l.Id))
            .Include(a => a.Adjustments.OrderBy(x => x.Id)).ThenInclude(x => x.PreviousLines.OrderBy(l => l.Id))
            .AsSplitQuery()
            .SingleOrDefaultAsync(a => a.Id == query.Id, ct);

        if (allocation is not null &&
            !actor.CanAccessCustodian(allocation.FromCustodianId) &&
            !actor.CanAccessCustodian(allocation.ToCustodianId))
        {
            throw new ForbiddenAccessException("You can only view allocations involving your assigned custodian.");
        }

        return allocation;
    }
}

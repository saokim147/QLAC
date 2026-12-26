using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetRecall(long Id);

public static class GetRecallHandler
{
    public static async Task<Recall?> Handle(
        GetRecall query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view recalls.");
        }

        var recall = await db.Recalls.AsNoTracking()
            .Include(r => r.Lines)
            .Include(r => r.Returns.OrderBy(x => x.Id)).ThenInclude(x => x.Lines)
            .AsSplitQuery()
            .SingleOrDefaultAsync(r => r.Id == query.Id, ct);

        if (recall is not null &&
            !actor.CanViewCustodian(recall.SuperiorCustodianId) &&
            !actor.CanViewCustodian(recall.SubordinateCustodianId))
        {
            throw new ForbiddenAccessException("You can only view recalls involving your assigned custodian.");
        }

        return recall;
    }
}

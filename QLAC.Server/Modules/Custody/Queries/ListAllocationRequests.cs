using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListAllocationRequests(
    long? SuperiorCustodianId = null,
    long? RequestingCustodianId = null,
    string? Status = null);

public sealed record GetAllocationRequest(long Id);

public static class AllocationRequestQueriesHandler
{
    public static Task<AllocationRequest[]> Handle(
        ListAllocationRequests query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var requests = Visible(db, actorAccessor);
        if (query.SuperiorCustodianId is { } superiorId)
        {
            requests = requests.Where(r => r.SuperiorCustodianId == superiorId);
        }

        if (query.RequestingCustodianId is { } requestingId)
        {
            requests = requests.Where(r => r.RequestingCustodianId == requestingId);
        }

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            requests = requests.Where(r => r.Status == query.Status);
        }

        return requests.OrderBy(r => r.Id).ToArrayAsync(ct);
    }

    public static Task<AllocationRequest?> Handle(
        GetAllocationRequest query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct) =>
        Visible(db, actorAccessor).SingleOrDefaultAsync(r => r.Id == query.Id, ct);

    private static IQueryable<AllocationRequest> Visible(CustodyDbContext db, ICurrentActorAccessor actorAccessor)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view allocation requests.");
        }

        IQueryable<AllocationRequest> requests = db.AllocationRequests.AsNoTracking()
            .Include(r => r.Lines.OrderBy(l => l.Id))
            .Include(r => r.Allocation!).ThenInclude(a => a.Lines.OrderBy(l => l.Id))
            .AsSplitQuery();
        var visibleIds = actor.ViewableCustodianIds;
        return actor.ViewsAllCustodians
            ? requests
            : requests.Where(r =>
                visibleIds.Contains(r.SuperiorCustodianId) ||
                visibleIds.Contains(r.RequestingCustodianId));
    }
}

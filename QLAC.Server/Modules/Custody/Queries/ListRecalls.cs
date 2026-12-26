using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListRecalls(
    long? SuperiorCustodianId = null,
    long? SubordinateCustodianId = null,
    string? Status = null);

public static class ListRecallsHandler
{
    public static Task<Recall[]> Handle(
        ListRecalls query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view recalls.");
        }

        IQueryable<Recall> recalls = db.Recalls.AsNoTracking()
            .Include(r => r.Lines)
            .Include(r => r.Returns.OrderBy(x => x.Id)).ThenInclude(x => x.Lines)
            .AsSplitQuery();
        if (!actor.ViewsAllCustodians)
        {
            var visibleIds = actor.ViewableCustodianIds;
            recalls = recalls.Where(r =>
                visibleIds.Contains(r.SuperiorCustodianId) ||
                visibleIds.Contains(r.SubordinateCustodianId));
        }

        if (query.SuperiorCustodianId is { } superiorId)
        {
            recalls = recalls.Where(r => r.SuperiorCustodianId == superiorId);
        }

        if (query.SubordinateCustodianId is { } subordinateId)
        {
            recalls = recalls.Where(r => r.SubordinateCustodianId == subordinateId);
        }

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            recalls = recalls.Where(r => r.Status == query.Status);
        }

        return recalls.OrderBy(r => r.Id).ToArrayAsync(ct);
    }
}

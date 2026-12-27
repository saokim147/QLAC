using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListAllocations(
    long? FromCustodianId = null,
    long? ToCustodianId = null,
    string? Status = null);

public static class ListAllocationsHandler
{
    public static Task<Allocation[]> Handle(
        ListAllocations query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view allocations.");
        }

        IQueryable<Allocation> allocations = db.Allocations.AsNoTracking()
            .Include(a => a.Lines.OrderBy(l => l.Id))
            .Include(a => a.Adjustments.OrderBy(x => x.Id)).ThenInclude(x => x.PreviousLines.OrderBy(l => l.Id))
            .AsSplitQuery();
        if (!actor.ViewsAllCustodians)
        {
            var visibleIds = actor.ViewableCustodianIds;
            allocations = allocations.Where(a =>
                visibleIds.Contains(a.FromCustodianId) ||
                visibleIds.Contains(a.ToCustodianId));
        }

        if (query.FromCustodianId is { } fromId)
        {
            allocations = allocations.Where(a => a.FromCustodianId == fromId);
        }

        if (query.ToCustodianId is { } toId)
        {
            allocations = allocations.Where(a => a.ToCustodianId == toId);
        }

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            allocations = allocations.Where(a => a.Status == query.Status);
        }

        return allocations.OrderBy(a => a.Id).ToArrayAsync(ct);
    }
}

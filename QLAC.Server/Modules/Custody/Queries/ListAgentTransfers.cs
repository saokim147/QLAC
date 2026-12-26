using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListAgentTransfers(long? CustodianId = null, long? RetailAgentId = null);

public static class ListAgentTransfersHandler
{
    public static Task<AgentTransfer[]> Handle(
        ListAgentTransfers query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view agent transfers.");
        }

        IQueryable<AgentTransfer> transfers = db.AgentTransfers.AsNoTracking()
            .Include(t => t.RetailAgent)
            .Include(t => t.Lines.OrderBy(l => l.Id));
        if (!actor.ViewsAllCustodians)
        {
            var visibleIds = actor.ViewableCustodianIds;
            transfers = transfers.Where(t => visibleIds.Contains(t.CustodianId));
        }

        if (query.CustodianId is { } custodianId)
        {
            transfers = transfers.Where(t => t.CustodianId == custodianId);
        }

        if (query.RetailAgentId is { } agentId)
        {
            transfers = transfers.Where(t => t.RetailAgentId == agentId);
        }

        return transfers.OrderByDescending(t => t.Id).ToArrayAsync(ct);
    }
}

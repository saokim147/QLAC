using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetAgentTransfer(long Id);

public static class GetAgentTransferHandler
{
    public static async Task<AgentTransfer?> Handle(
        GetAgentTransfer query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view agent transfers.");
        }

        var transfer = await db.AgentTransfers.AsNoTracking()
            .Include(t => t.RetailAgent)
            .Include(t => t.Lines.OrderBy(l => l.Id))
            .SingleOrDefaultAsync(t => t.Id == query.Id, ct);
        if (transfer is not null && !actor.CanViewCustodian(transfer.CustodianId))
        {
            throw new ForbiddenAccessException("You can only view agent transfers of your assigned custodian.");
        }

        return transfer;
    }
}

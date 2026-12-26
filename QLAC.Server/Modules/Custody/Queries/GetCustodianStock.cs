using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record CustodianStock(
    long CustodianId,
    SerialHolding[] SerialHoldings,
    QuantityBalance[] QuantityBalances,
    AgentQuantityBalance[] AgentBalances,
    RetailAgent[] Agents);

public sealed record GetCustodianStock(long CustodianId);

public static class GetCustodianStockHandler
{
    public static async Task<CustodianStock> Handle(
        GetCustodianStock query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded || !actor.CanViewCustodian(query.CustodianId))
        {
            throw new ForbiddenAccessException("You can only view stock for your assigned custodian.");
        }
        var holdings = await db.SerialHoldings.AsNoTracking()
            .Where(h => h.CustodianId == query.CustodianId)
            .OrderBy(h => h.TemplateId)
            .ThenBy(h => h.SeqFrom)
            .ToArrayAsync(ct);

        var balances = await db.QuantityBalances.AsNoTracking()
            .Where(b => b.CustodianId == query.CustodianId)
            .OrderBy(b => b.TemplateId)
            .ToArrayAsync(ct);

        var agentBalances = await db.AgentQuantityBalances.AsNoTracking()
            .Where(b => b.CustodianId == query.CustodianId && b.HeldQuantity > 0)
            .OrderBy(b => b.TemplateId)
            .ThenBy(b => b.RetailAgentId)
            .ToArrayAsync(ct);

        var agentIds = holdings.Select(h => h.RetailAgentId).OfType<long>()
            .Concat(agentBalances.Select(b => b.RetailAgentId))
            .Distinct()
            .ToArray();
        var agents = await db.RetailAgents.AsNoTracking()
            .Where(a => agentIds.Contains(a.Id))
            .OrderBy(a => a.Code)
            .ToArrayAsync(ct);

        return new CustodianStock(query.CustodianId, holdings, balances, agentBalances, agents);
    }
}

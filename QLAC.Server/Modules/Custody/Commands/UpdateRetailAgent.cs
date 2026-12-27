using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record UpdateRetailAgentRequest(string Name, long ManagingCustodianId);

public sealed record UpdateRetailAgent(long AgentId, string Name, long ManagingCustodianId);

public sealed class UpdateRetailAgentValidator : AbstractValidator<UpdateRetailAgent>
{
    public UpdateRetailAgentValidator()
    {
        RuleFor(x => x.Name).NotEmpty();
        RuleFor(x => x.ManagingCustodianId).GreaterThan(0);
    }
}

public static class UpdateRetailAgentHandler
{
    public static async Task<bool> Handle(
        UpdateRetailAgent command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        actor.Require(Permissions.AgentsManage);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var agent = await RetailAgentRules.LoadLockedAsync(db, command.AgentId, ct);
        if (agent is null)
        {
            return false;
        }

        await RetailAgentRules.EnsureManageableAsync(
            db, actor, ct, agent.ManagingCustodianId, command.ManagingCustodianId);
        if (agent.ManagingCustodianId != command.ManagingCustodianId &&
            await new CustodyStock(db).IsHeldByAgentAsync(agent.Id, ct))
        {
            throw new CustodyConflictException("Take back the certificates this agent holds before moving it to another unit.");
        }

        agent.Name = command.Name.Trim();
        agent.ManagingCustodianId = command.ManagingCustodianId;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }
}

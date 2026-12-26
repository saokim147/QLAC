using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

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
        RecallRules.RequireOperator(actor);

        var agent = await db.RetailAgents.SingleOrDefaultAsync(a => a.Id == command.AgentId, ct);
        if (agent is null)
        {
            return false;
        }

        await RetailAgentRules.EnsureManageableAsync(
            db, actor, ct, agent.ManagingCustodianId, command.ManagingCustodianId);
        agent.Name = command.Name.Trim();
        agent.ManagingCustodianId = command.ManagingCustodianId;
        await db.SaveChangesAsync(ct);
        return true;
    }
}

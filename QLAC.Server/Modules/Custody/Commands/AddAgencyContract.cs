using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record AddAgencyContract(long AgentId, AgencyContractInput Contract);

public sealed class AddAgencyContractValidator : AbstractValidator<AddAgencyContract>
{
    public AddAgencyContractValidator()
    {
        RuleFor(x => x.Contract.ContractNumber)
            .NotEmpty()
            .OverridePropertyName(nameof(AgencyContractInput.ContractNumber));
        RuleFor(x => x.Contract.StartsOn).NotEmpty().OverridePropertyName(nameof(AgencyContractInput.StartsOn));
        RuleFor(x => x.Contract.EndsOn)
            .GreaterThanOrEqualTo(x => x.Contract.StartsOn)
            .WithMessage("The end date must be on or after the start date.")
            .OverridePropertyName(nameof(AgencyContractInput.EndsOn));
    }
}

public static class AddAgencyContractHandler
{
    public static async Task<bool> Handle(
        AddAgencyContract command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        var recordedBy = actor.Require(Permissions.AgentsManage);
        var agent = await db.RetailAgents.AsNoTracking().SingleOrDefaultAsync(a => a.Id == command.AgentId, ct);
        if (agent is null)
        {
            return false;
        }

        await RetailAgentRules.EnsureManageableAsync(db, actor, ct, agent.ManagingCustodianId);

        var contract = await RetailAgentRules.CreateContractAsync(db, command.Contract, recordedBy, ct);
        contract.RetailAgentId = command.AgentId;
        db.AgencyContracts.Add(contract);
        await db.SaveChangesAsync(ct);
        return true;
    }
}

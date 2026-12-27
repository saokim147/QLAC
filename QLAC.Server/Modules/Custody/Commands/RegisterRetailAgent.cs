using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record AgencyContractInput(string ContractNumber, DateOnly StartsOn, DateOnly? EndsOn = null);

public sealed record RegisterRetailAgentRequest(
    string Code,
    string Name,
    long ManagingCustodianId,
    AgencyContractInput? Contract = null);

public sealed class AgencyContractInputValidator : AbstractValidator<AgencyContractInput>
{
    public AgencyContractInputValidator()
    {
        RuleFor(x => x.ContractNumber).NotEmpty();
        RuleFor(x => x.StartsOn).NotEmpty();
        RuleFor(x => x.EndsOn)
            .GreaterThanOrEqualTo(x => x.StartsOn)
            .WithMessage("The end date must be on or after the start date.");
    }
}

public sealed class RegisterRetailAgentValidator : AbstractValidator<RegisterRetailAgentRequest>
{
    public RegisterRetailAgentValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.Name).NotEmpty();
        RuleFor(x => x.ManagingCustodianId).GreaterThan(0);
        RuleFor(x => x.Contract!).SetValidator(new AgencyContractInputValidator()).When(x => x.Contract is not null);
    }
}

public static class RegisterRetailAgentHandler
{
    public static async Task<long> Handle(
        RegisterRetailAgentRequest command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        var recordedBy = actor.Require(Permissions.AgentsManage);
        await RetailAgentRules.EnsureManageableAsync(db, actor, ct, command.ManagingCustodianId);

        var code = command.Code.Trim().ToUpperInvariant();
        if (await db.RetailAgents.AnyAsync(a => a.Code == code, ct))
        {
            throw new CustodyConflictException($"Agent code '{code}' is already in use.");
        }

        var agent = new RetailAgent
        {
            Code = code,
            Name = command.Name.Trim(),
            ManagingCustodianId = command.ManagingCustodianId,
            RecordedBy = recordedBy,
            RecordedAt = DateTimeOffset.UtcNow
        };
        if (command.Contract is { } contract)
        {
            agent.Contracts.Add(await RetailAgentRules.CreateContractAsync(db, contract, recordedBy, ct));
        }

        db.RetailAgents.Add(agent);
        await db.SaveChangesAsync(ct);
        return agent.Id;
    }
}

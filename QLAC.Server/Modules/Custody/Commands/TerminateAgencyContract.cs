using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record TerminateAgencyContractRequest(DateOnly TerminatedOn, string Reason);

public sealed record TerminateAgencyContract(long AgentId, long ContractId, DateOnly TerminatedOn, string Reason);

public sealed class TerminateAgencyContractValidator : AbstractValidator<TerminateAgencyContract>
{
    public TerminateAgencyContractValidator()
    {
        RuleFor(x => x.TerminatedOn).NotEmpty();
        RuleFor(x => x.Reason).NotEmpty();
    }
}

public static class TerminateAgencyContractHandler
{
    public static async Task<bool> Handle(
        TerminateAgencyContract command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var terminatedBy = RecallRules.RequireOperator(actorAccessor.Current);
        var contract = await db.AgencyContracts.SingleOrDefaultAsync(
            c => c.Id == command.ContractId && c.RetailAgentId == command.AgentId, ct);
        if (contract is null)
        {
            return false;
        }

        if (contract.TerminatedOn is not null)
        {
            throw new CustodyConflictException("This contract is already terminated.");
        }

        if (command.TerminatedOn < contract.StartsOn || command.TerminatedOn > contract.EndsOn)
        {
            throw VoucherLineRules.Invalid(
                nameof(command.TerminatedOn), "The termination date must fall within the contract period.");
        }

        contract.TerminatedOn = command.TerminatedOn;
        contract.TerminatedBy = terminatedBy;
        contract.TerminationReason = command.Reason.Trim();
        await db.SaveChangesAsync(ct);
        return true;
    }
}

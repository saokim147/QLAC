using FluentValidation;
using FluentValidation.Results;
using QLAC.Server.Modules.Custody.Queries;
using QLAC.Server.Modules.Identity.KeycloakAdmin;
using Wolverine;

namespace QLAC.Server.Modules.Identity.Commands;

public sealed record AssignUserCustodian(string UserId, long? CustodianId);

public sealed class AssignUserCustodianValidator : AbstractValidator<AssignUserCustodian>
{
    public AssignUserCustodianValidator()
    {
        RuleFor(x => x.UserId).NotEmpty();
        RuleFor(x => x.CustodianId).GreaterThan(0);
    }
}

public static class AssignUserCustodianHandler
{
    public static async Task<bool> Handle(
        AssignUserCustodian command,
        KeycloakAdminClient keycloak,
        IMessageBus bus,
        CancellationToken ct)
    {
        if (command.CustodianId is { } custodianId &&
            !await bus.InvokeAsync<bool>(new CheckCustodianExists(custodianId), ct))
        {
            throw new ValidationException([new ValidationFailure(nameof(command.CustodianId), "Unknown custodian.")]);
        }

        return await keycloak.SetUserCustodianAsync(command.UserId, command.CustodianId, ct);
    }
}

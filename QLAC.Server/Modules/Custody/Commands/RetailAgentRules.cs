using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

internal static class RetailAgentRules
{
    public static async Task<RetailAgent?> LoadLockedAsync(CustodyDbContext db, long id, CancellationToken ct) =>
        (await db.RetailAgents.FromSql($"SELECT * FROM retail_agent WHERE id = {id} FOR UPDATE").ToListAsync(ct))
        .SingleOrDefault();

    public static async Task EnsureManageableAsync(
        CustodyDbContext db, ActorContext actor, CancellationToken ct, params long[] managingCustodianIds)
    {
        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        if (!managingCustodianIds.All(hierarchy.Contains))
        {
            throw VoucherLineRules.Invalid(nameof(RetailAgent.ManagingCustodianId), "Unknown custodian.");
        }

        if (!actor.ActsForAllCustodians &&
            !managingCustodianIds.All(id => hierarchy.IsWithinAny(id, actor.AllowedCustodianIds)))
        {
            throw new ForbiddenAccessException("You can only manage agents of your assigned custodian and the units below it.");
        }
    }

    public static async Task<AgencyContract> CreateContractAsync(
        CustodyDbContext db, AgencyContractInput input, string recordedBy, CancellationToken ct)
    {
        var number = input.ContractNumber.Trim();
        if (await db.AgencyContracts.AnyAsync(c => c.ContractNumber == number, ct))
        {
            throw new CustodyConflictException($"Contract number '{number}' is already in use.");
        }

        return new AgencyContract
        {
            ContractNumber = number,
            StartsOn = input.StartsOn,
            EndsOn = input.EndsOn,
            RecordedBy = recordedBy,
            RecordedAt = DateTimeOffset.UtcNow
        };
    }
}

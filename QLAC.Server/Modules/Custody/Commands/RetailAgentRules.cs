using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

internal static class RetailAgentRules
{
    public static async Task EnsureCustodianExistsAsync(CustodyDbContext db, long custodianId, CancellationToken ct)
    {
        if (!await db.Custodians.AnyAsync(c => c.Id == custodianId, ct))
        {
            throw VoucherLineRules.Invalid(nameof(RetailAgent.ManagingCustodianId), "Unknown custodian.");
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

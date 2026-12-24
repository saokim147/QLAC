using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Checks and lookups shared by the commands that act on an allocation request.</summary>
internal static class AllocationRequestRules
{
    /// <summary>
    /// Loads a request and locks it until the transaction ends, so it cannot be allocated against twice,
    /// or allocated against while it is being rejected or withdrawn.
    /// </summary>
    public static async Task<AllocationRequest?> LoadLockedAsync(CustodyDbContext db, long id, CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync($"SELECT 1 FROM allocation_request WHERE id = {id} FOR UPDATE", ct);
        return await db.AllocationRequests.Include(r => r.Lines).SingleOrDefaultAsync(r => r.Id == id, ct);
    }

    public static void Close(AllocationRequest request, string status, string closedBy, string? reason = null)
    {
        if (request.Status != AllocationRequestStatus.Requested)
        {
            throw new CustodyConflictException($"This allocation request is no longer open; it is {request.Status}.");
        }

        request.Status = status;
        request.ClosedBy = closedBy;
        request.ClosedAt = DateTimeOffset.UtcNow;
        request.CloseReason = reason;
    }

    /// <summary>Checks that a new allocation answers the request: same two units, and nothing beyond what was asked.</summary>
    public static void EnsureAnsweredBy(AllocationRequest request, Allocation allocation)
    {
        if (request.SuperiorCustodianId != allocation.FromCustodianId ||
            request.RequestingCustodianId != allocation.ToCustodianId)
        {
            throw new CustodyConflictException(
                "An allocation for a request must go from the superior it was sent to, to the custodian that asked.");
        }

        var requested = request.Lines.ToDictionary(l => l.TemplateId, l => l.Quantity);
        var given = new Dictionary<long, long>();
        foreach (var (index, line) in allocation.Lines.Index())
        {
            if (!requested.TryGetValue(line.TemplateId, out var limit))
            {
                throw new CustodyConflictException($"Line {index + 1}: this template was not requested.");
            }

            var total = given.GetValueOrDefault(line.TemplateId) + (line.SerialCount ?? line.Quantity);
            given[line.TemplateId] = total;
            if (total > limit)
            {
                throw new CustodyConflictException($"Line {index + 1}: {total} allocated, but only {limit} requested.");
            }
        }
    }
}

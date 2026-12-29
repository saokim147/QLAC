using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

internal static class LossReportRules
{
    public static string RequireDecider(ActorContext actor, long actingCustodianId) =>
        actor.Require(Permissions.LossApprove, actingCustodianId);

    public static async Task<LossReport?> LoadPendingAsync(
        CustodyDbContext db, ActorContext actor, long id, long actingCustodianId, CancellationToken ct)
    {
        var report = await db.LossReports.Include(r => r.Lines).SingleOrDefaultAsync(r => r.Id == id, ct);
        if (report is null)
        {
            return null;
        }

        if (report.ApproverCustodianId != actingCustodianId)
        {
            throw new CustodyConflictException("Only the direct superior of the reporting unit can do this step.");
        }

        if (report.ApproverCustodianId == report.CustodianId && !actor.ActsForAllCustodians)
        {
            actor.RequireAdmin();
        }

        return report.Status == LossReportStatus.Pending
            ? report
            : throw new CustodyConflictException($"This report is already {report.Status}.");
    }

    public static void Decide(LossReport report, string status, string decidedBy, string? rejectionReason)
    {
        report.Status = status;
        report.DecidedBy = decidedBy;
        report.DecidedAt = DateTimeOffset.UtcNow;
        report.RejectionReason = rejectionReason;
    }
}

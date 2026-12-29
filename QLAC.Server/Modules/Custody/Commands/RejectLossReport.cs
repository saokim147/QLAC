using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record RejectLossReportRequest(long ActingCustodianId, string Reason);

public sealed record RejectLossReport(long ReportId, long ActingCustodianId, string Reason);

public sealed class RejectLossReportValidator : AbstractValidator<RejectLossReport>
{
    public RejectLossReportValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(1000);
    }
}

public static class RejectLossReportHandler
{
    public static async Task<bool> Handle(
        RejectLossReport command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        var username = LossReportRules.RequireDecider(actor, command.ActingCustodianId);
        try
        {
            var report = await LossReportRules.LoadPendingAsync(db, actor, command.ReportId, command.ActingCustodianId, ct);
            if (report is null)
            {
                return false;
            }

            LossReportRules.Decide(report, LossReportStatus.Rejected, username, command.Reason.Trim());
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }
}

using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record ApproveLossReportRequest(long ActingCustodianId);

public sealed record ApproveLossReport(long ReportId, long ActingCustodianId);

public sealed class ApproveLossReportValidator : AbstractValidator<ApproveLossReport>
{
    public ApproveLossReportValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
    }
}

public static class ApproveLossReportHandler
{
    public static async Task<bool> Handle(
        ApproveLossReport command,
        CustodyDbContext db,
        IMessageBus bus,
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

            var templates = new Dictionary<long, CatalogTemplateSnapshot>();
            foreach (var templateId in report.Lines.Select(l => l.TemplateId).Distinct())
            {
                templates[templateId] = await RecallRules.GetTemplateAsync(bus, templateId, "Lines", ct);
            }

            await new CustodyStock(db).WriteOffAsync(report, report.ToStockLines(), templates, ct);
            LossReportRules.Decide(report, LossReportStatus.Approved, username, null);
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

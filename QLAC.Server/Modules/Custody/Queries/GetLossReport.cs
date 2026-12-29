using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetLossReport(long Id);

public static class GetLossReportHandler
{
    public static async Task<LossReport?> Handle(
        GetLossReport query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view loss reports.");
        }

        var report = await db.LossReports.AsNoTracking()
            .Include(r => r.Lines)
            .Include(r => r.RetailAgent)
            .SingleOrDefaultAsync(r => r.Id == query.Id, ct);

        if (report is not null &&
            !actor.CanViewCustodian(report.CustodianId) &&
            !actor.CanViewCustodian(report.ApproverCustodianId))
        {
            throw new ForbiddenAccessException("You can only view loss reports involving your assigned custodian.");
        }

        return report;
    }
}

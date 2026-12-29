using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListLossReports(
    long? CustodianId = null,
    long? ApproverCustodianId = null,
    string? Status = null);

public static class ListLossReportsHandler
{
    public static Task<LossReport[]> Handle(
        ListLossReports query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view loss reports.");
        }

        IQueryable<LossReport> reports = db.LossReports.AsNoTracking()
            .Include(r => r.Lines)
            .Include(r => r.RetailAgent);
        if (!actor.ViewsAllCustodians)
        {
            var visibleIds = actor.ViewableCustodianIds;
            reports = reports.Where(r =>
                visibleIds.Contains(r.CustodianId) || visibleIds.Contains(r.ApproverCustodianId));
        }

        if (query.CustodianId is { } custodianId)
        {
            reports = reports.Where(r => r.CustodianId == custodianId);
        }

        if (query.ApproverCustodianId is { } approverId)
        {
            reports = reports.Where(r => r.ApproverCustodianId == approverId);
        }

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            reports = reports.Where(r => r.Status == query.Status);
        }

        return reports.OrderBy(r => r.Id).ToArrayAsync(ct);
    }
}

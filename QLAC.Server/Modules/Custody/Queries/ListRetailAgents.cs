using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public static class AgencyContractStatus
{
    public const string Upcoming = "UPCOMING";
    public const string Active = "ACTIVE";
    public const string Expired = "EXPIRED";
    public const string Terminated = "TERMINATED";

    internal static Expression<Func<AgencyContract, bool>> IsActiveOn(DateOnly day) => c =>
        c.StartsOn <= day && (c.EndsOn == null || c.EndsOn >= day) && (c.TerminatedOn == null || c.TerminatedOn > day);

    internal static string On(AgencyContract contract, DateOnly day) =>
        contract.TerminatedOn <= day ? Terminated
        : contract.EndsOn < day ? Expired
        : contract.StartsOn > day ? Upcoming
        : Active;
}

public sealed record AgencyContractView(
    long Id,
    string ContractNumber,
    DateOnly StartsOn,
    DateOnly? EndsOn,
    DateOnly? TerminatedOn,
    string? TerminatedBy,
    string? TerminationReason,
    string Status);

public sealed record RetailAgentView(
    long Id,
    string Code,
    string Name,
    long ManagingCustodianId,
    bool HasActiveContract,
    AgencyContractView[] Contracts);

public sealed record ListRetailAgents(
    int? Page = null,
    int? PageSize = null,
    string? Search = null,
    long? ManagingCustodianId = null,
    bool? HasActiveContract = null,
    bool? IncludeUnitsBelow = null);

public static class ListRetailAgentsHandler
{
    public static async Task<PagedList<RetailAgentView>> Handle(
        ListRetailAgents query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to look up agents.");
        }

        var today = VietnamTime.Today;
        var isActive = AgencyContractStatus.IsActiveOn(today);
        IQueryable<RetailAgent> agents = db.RetailAgents.AsNoTracking()
            .Include(a => a.Contracts.OrderByDescending(c => c.StartsOn).ThenByDescending(c => c.Id));

        var search = query.Search?.Trim() ?? "";
        if (search != "")
        {
            var pattern = $"%{search.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            agents = agents.Where(a =>
                EF.Functions.ILike(a.Code, pattern) ||
                EF.Functions.ILike(a.Name, pattern) ||
                a.Contracts.Any(c => EF.Functions.ILike(c.ContractNumber, pattern)));
        }

        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        if (!actor.ViewsAllCustodians)
        {
            var visibleIds = actor.AllowedCustodianIds.SelectMany(hierarchy.GetSubtree)
                .Union(actor.CustodianIdsFor(Permissions.AgentsManage))
                .Union(actor.ViewableCustodianIds)
                .ToArray();
            agents = agents.Where(a => visibleIds.Contains(a.ManagingCustodianId));
        }

        if (query.ManagingCustodianId is { } custodianId)
        {
            var unitIds = query.IncludeUnitsBelow == false ? [custodianId] : hierarchy.GetSubtree(custodianId);
            agents = agents.Where(a => unitIds.Contains(a.ManagingCustodianId));
        }

        if (query.HasActiveContract is { } hasActiveContract)
        {
            agents = agents.Where(a => a.Contracts.AsQueryable().Any(isActive) == hasActiveContract);
        }

        var exactCode = search.ToUpperInvariant();
        var page = await agents
            .OrderByDescending(a => a.Code == exactCode)
            .ThenBy(a => a.Code)
            .ToPagedListAsync(PagedQuery.Resolve(query.Page, query.PageSize), ct);
        return new PagedList<RetailAgentView>(
            [.. page.Items.Select(a => ToView(a, today))], page.Page, page.PageSize, page.TotalCount);
    }

    private static RetailAgentView ToView(RetailAgent agent, DateOnly today)
    {
        AgencyContractView[] contracts =
        [
            .. agent.Contracts.Select(c => new AgencyContractView(
                c.Id, c.ContractNumber, c.StartsOn, c.EndsOn, c.TerminatedOn, c.TerminatedBy, c.TerminationReason,
                AgencyContractStatus.On(c, today)))
        ];
        return new RetailAgentView(
            agent.Id, agent.Code, agent.Name, agent.ManagingCustodianId,
            contracts.Any(c => c.Status == AgencyContractStatus.Active), contracts);
    }
}

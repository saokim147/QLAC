using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record ListTemporaryDeclarations(
    long? HolderCustodianId = null,
    string? Status = null);

public static class ListTemporaryDeclarationsHandler
{
    public static Task<TemporaryDeclaration[]> Handle(
        ListTemporaryDeclarations query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to view temporary declarations.");
        }

        IQueryable<TemporaryDeclaration> declarations = db.TemporaryDeclarations.AsNoTracking()
            .Include(d => d.RetailAgent)
            .Include(d => d.Lines);
        if (!actor.ViewsAllCustodians)
        {
            var visibleIds = actor.ViewableCustodianIds;
            declarations = declarations.Where(d =>
                visibleIds.Contains(d.HolderCustodianId) ||
                visibleIds.Contains(d.DeclaringCustodianId));
        }

        if (query.HolderCustodianId is { } holderId)
        {
            declarations = declarations.Where(d => d.HolderCustodianId == holderId);
        }

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            declarations = declarations.Where(d => d.Status == query.Status);
        }

        return declarations.OrderByDescending(d => d.Id).ToArrayAsync(ct);
    }
}

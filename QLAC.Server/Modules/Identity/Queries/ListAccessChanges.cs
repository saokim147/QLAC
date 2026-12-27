using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Identity.Data;

namespace QLAC.Server.Modules.Identity.Queries;

public sealed record ListAccessChanges(int? Page = null, int? PageSize = null);

public static class ListAccessChangesHandler
{
    public static async Task<PagedList<AccessChange>> Handle(
        ListAccessChanges query, IdentityDbContext db, ICurrentActorAccessor actorAccessor, CancellationToken ct)
    {
        actorAccessor.Current.RequireAdmin();
        return await db.Changes.AsNoTracking()
            .OrderByDescending(c => c.Id)
            .ToPagedListAsync(PagedQuery.Resolve(query.Page, query.PageSize), ct);
    }
}

using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.Data;

namespace QLAC.Server.Modules.Identity.Queries;

public sealed record ListRoles;

public sealed record RoleView(string Name, string Label, IReadOnlyList<string> Permissions, int Version);

public static class ListRolesHandler
{
    public static async Task<RoleView[]> Handle(
        ListRoles query, IdentityDbContext db, ICurrentActorAccessor actorAccessor, CancellationToken ct)
    {
        actorAccessor.Current.RequireAdmin();
        var roles = await db.Roles.AsNoTracking().Include(r => r.Permissions).OrderBy(r => r.Id).ToListAsync(ct);
        return [.. roles.Select(r => new RoleView(r.Name, r.Label, r.PermissionNames(), r.Version))];
    }
}

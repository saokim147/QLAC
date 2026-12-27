using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.Data;
using QLAC.Server.Modules.Identity.KeycloakAdmin;

namespace QLAC.Server.Modules.Identity.Commands;

public sealed record DeleteRole(string Name, int Version);

public static class DeleteRoleHandler
{
    public static async Task<bool> Handle(
        DeleteRole command,
        IdentityDbContext db,
        KeycloakAdminClient keycloak,
        DatabaseRoleMatrixSource matrix,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var changedBy = actorAccessor.Current.RequireAdmin();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var role = await RoleRules.LoadLockedAsync(db, command.Name, command.Version, ct);
        if (role is null)
        {
            return false;
        }

        if ((await keycloak.GetRoleMembersAsync(role.Name, 0, 1, ct)).Count > 0)
        {
            throw new IdentityConflictException(IdentityConflictException.RoleInUse);
        }

        db.Changes.Add(new AccessChange
        {
            Kind = AccessChangeKind.RoleDeleted,
            Subject = role.Name,
            ChangedBy = changedBy,
            LabelBefore = role.Label,
            EntriesBefore = role.PermissionNames(),
        });
        db.Roles.Remove(role);
        await db.SaveChangesAsync(ct);
        await keycloak.DeleteRealmRoleAsync(role.Name, ct);
        await tx.CommitAsync(CancellationToken.None);

        await matrix.ReloadAsync();
        return true;
    }
}

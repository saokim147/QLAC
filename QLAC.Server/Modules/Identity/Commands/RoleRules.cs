using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.Data;

namespace QLAC.Server.Modules.Identity.Commands;

internal static class RoleRules
{
    public const int MaxLabelLength = 100;

    public static void MustBeKnownPermissions<T>(this IRuleBuilder<T, IReadOnlyList<PermissionGrant>> permissions) =>
        permissions
            .NotNull()
            .Must(names => names is null || names.All(g => g is not null && Permissions.All.Contains(g.Permission) && Enum.IsDefined(g.Reach)))
            .WithMessage($"Permissions must be among: {string.Join(", ", Permissions.All)}.")
            .Must(names => names is null || names.Select(g => g?.Permission).Distinct().Count() == names.Count)
            .WithMessage("Each permission can be listed only once.")
            .Must(names => names is null || !names.Contains(new PermissionGrant(Permissions.StockView, Reach.Own)))
            .WithMessage("Everyone views their own unit already. Give stock.view a wider reach.")
            .Must(names => names is null || names.All(g => g is null || g.Permission != Permissions.LossReport || g.Reach == Reach.Own))
            .WithMessage("Only a unit's own warehouse keeper reports loss and damage. Keep loss.report on the own unit.");

    public static async Task<AccessRole?> LoadLockedAsync(IdentityDbContext db, string name, int version, CancellationToken ct)
    {
        var role = (await db.Roles.FromSql($"SELECT * FROM access_role WHERE name = {name} FOR UPDATE").ToListAsync(ct))
            .SingleOrDefault();
        if (role is null)
        {
            return null;
        }

        if (role.Version != version)
        {
            throw new IdentityConflictException(IdentityConflictException.RoleChanged);
        }

        await db.Entry(role).Collection(r => r.Permissions).LoadAsync(ct);
        return role;
    }
}

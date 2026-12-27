using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.Data;

namespace QLAC.Server.Modules.Identity.Commands;

public sealed record UpdateRoleRequest(string Label, IReadOnlyList<PermissionGrant> Permissions, int Version);

public sealed record UpdateRole(string Name, string Label, IReadOnlyList<PermissionGrant> Permissions, int Version);

public sealed class UpdateRoleValidator : AbstractValidator<UpdateRole>
{
    public UpdateRoleValidator()
    {
        RuleFor(x => x.Label).NotEmpty().MaximumLength(RoleRules.MaxLabelLength);
        RuleFor(x => x.Permissions).MustBeKnownPermissions();
        RuleFor(x => x.Version).GreaterThan(0);
    }
}

public static class UpdateRoleHandler
{
    public static async Task<bool> Handle(
        UpdateRole command,
        IdentityDbContext db,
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

        var change = new AccessChange
        {
            Kind = AccessChangeKind.RoleUpdated,
            Subject = role.Name,
            ChangedBy = changedBy,
            LabelBefore = role.Label,
            EntriesBefore = role.DescribeGrants(),
        };
        role.Label = command.Label.Trim();
        role.Permissions.RemoveAll(held => command.Permissions.All(p => p.Permission != held.Permission));
        foreach (var (permission, reach) in command.Permissions)
        {
            if (role.Permissions.Find(held => held.Permission == permission) is { } held)
            {
                held.Reach = reach;
            }
            else
            {
                role.Permissions.Add(new AccessRolePermission { Permission = permission, Reach = reach });
            }
        }

        role.Version++;
        change.LabelAfter = role.Label;
        change.EntriesAfter = role.DescribeGrants();
        db.Changes.Add(change);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        await matrix.ReloadAsync();
        return true;
    }
}

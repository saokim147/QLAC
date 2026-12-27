using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.Data;
using QLAC.Server.Modules.Identity.KeycloakAdmin;

namespace QLAC.Server.Modules.Identity.Commands;

public sealed record CreateRole(string Name, string Label, IReadOnlyList<PermissionGrant> Permissions);

public sealed class CreateRoleValidator : AbstractValidator<CreateRole>
{
    public CreateRoleValidator()
    {
        RuleFor(x => x.Name).NotEmpty().Matches("^[a-z][a-z0-9_]{2,49}$")
            .WithMessage("Use 3 to 50 lowercase letters, digits or underscores, starting with a letter.");
        RuleFor(x => x.Label).NotEmpty().MaximumLength(RoleRules.MaxLabelLength);
        RuleFor(x => x.Permissions).MustBeKnownPermissions();
    }
}

public static class CreateRoleHandler
{
    public static async Task<string> Handle(
        CreateRole command,
        IdentityDbContext db,
        KeycloakAdminClient keycloak,
        DatabaseRoleMatrixSource matrix,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var changedBy = actorAccessor.Current.RequireAdmin();
        if (command.Name == QlacRoles.Admin ||
            await db.Roles.AnyAsync(r => r.Name == command.Name, ct) ||
            await keycloak.GetRealmRoleAsync(command.Name, ct) is not null)
        {
            throw new IdentityConflictException(IdentityConflictException.RoleNameTaken);
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var role = new AccessRole
        {
            Name = command.Name,
            Label = command.Label.Trim(),
            Permissions = [.. command.Permissions.Select(p => new AccessRolePermission { Permission = p.Permission, Reach = p.Reach })],
        };
        db.Roles.Add(role);
        db.Changes.Add(new AccessChange
        {
            Kind = AccessChangeKind.RoleCreated,
            Subject = role.Name,
            ChangedBy = changedBy,
            LabelAfter = role.Label,
            EntriesAfter = role.DescribeGrants(),
        });
        await db.SaveChangesAsync(ct);

        await keycloak.CreateRealmRoleAsync(role.Name, role.Label, ct);
        try
        {
            await tx.CommitAsync(CancellationToken.None);
        }
        catch
        {
            await keycloak.DeleteRealmRoleAsync(role.Name, CancellationToken.None);
            throw;
        }

        await matrix.ReloadAsync();
        return role.Name;
    }
}

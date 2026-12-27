using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.Data;
using QLAC.Server.Modules.Identity.KeycloakAdmin;
using QLAC.Server.Modules.Identity.Models;

namespace QLAC.Server.Modules.Identity.Commands;

public sealed record AssignUserRoles(string UserId, IReadOnlyList<string> Roles);

public sealed class AssignUserRolesValidator : AbstractValidator<AssignUserRoles>
{
    public AssignUserRolesValidator(IRoleMatrixSource roleMatrix)
    {
        RuleFor(x => x.UserId).NotEmpty();
        RuleFor(x => x.Roles).NotNull();
        RuleForEach(x => x.Roles)
            .Must(role => !string.Equals(role?.Trim(), QlacRoles.Admin, StringComparison.OrdinalIgnoreCase))
            .WithErrorCode("AdminRoleNotAssignable")
            .WithMessage("The admin role cannot be assigned through user administration.")
            .Must(role => role is not null &&
                          (string.Equals(role.Trim(), QlacRoles.Admin, StringComparison.OrdinalIgnoreCase) ||
                           roleMatrix.Current.IsBusinessRole(role.Trim())))
            .WithMessage(_ => $"Role must be one of: {string.Join(", ", roleMatrix.Current.BusinessRoles)}.");
    }
}

public static class AssignUserRolesHandler
{
    public static async Task<bool> Handle(
        AssignUserRoles command,
        IdentityDbContext db,
        KeycloakAdminClient keycloak,
        IRoleMatrixSource roleMatrix,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var changedBy = actorAccessor.Current.RequireAdmin();
        var user = await keycloak.GetUserAsync(command.UserId, ct);
        if (user is null)
        {
            return false;
        }

        var wanted = command.Roles
            .Select(r => r.Trim().ToLowerInvariant())
            .ToHashSet(StringComparer.Ordinal);
        var current = (await keycloak.GetUserRealmRolesAsync(user.Id, ct))
            .Select(r => r.Name)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var assignable = roleMatrix.Current.BusinessRoles;
        var toAdd = assignable.Where(r => wanted.Contains(r) && !current.Contains(r)).ToList();
        var toRemove = assignable.Where(r => !wanted.Contains(r) && current.Contains(r)).ToList();

        if (toAdd.Count == 0 && toRemove.Count == 0)
        {
            return true;
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var stillThere = await db.Database
            .SqlQuery<string>($"SELECT name AS \"Value\" FROM access_role WHERE name = ANY({toAdd}) FOR SHARE")
            .ToListAsync(ct);
        if (stillThere.Count < toAdd.Count)
        {
            throw new IdentityConflictException(IdentityConflictException.RoleChanged);
        }

        var change = new AccessChange
        {
            Kind = AccessChangeKind.UserRolesSet,
            Subject = user.Username,
            ChangedBy = changedBy,
            EntriesBefore = [.. assignable.Where(current.Contains)],
            EntriesAfter = [.. assignable.Where(wanted.Contains)],
        };
        db.Changes.Add(change);
        await db.SaveChangesAsync(ct);

        if (toAdd.Count > 0)
        {
            await keycloak.AddRealmRolesAsync(user.Id, await ResolveAsync(keycloak, toAdd, ct), ct);
        }

        if (toRemove.Count > 0)
        {
            try
            {
                await keycloak.RemoveRealmRolesAsync(user.Id, await ResolveAsync(keycloak, toRemove, ct), ct);
            }
            catch when (toAdd.Count > 0)
            {
                change.EntriesAfter = [.. assignable.Where(r => current.Contains(r) || wanted.Contains(r))];
                await db.SaveChangesAsync(CancellationToken.None);
                await tx.CommitAsync(CancellationToken.None);
                throw;
            }
        }

        await tx.CommitAsync(CancellationToken.None);
        return true;
    }

    private static async Task<IReadOnlyList<KeycloakRole>> ResolveAsync(
        KeycloakAdminClient keycloak, IReadOnlyList<string> names, CancellationToken ct)
    {
        var roles = new List<KeycloakRole>(names.Count);
        foreach (var name in names)
        {
            roles.Add(await keycloak.GetRealmRoleAsync(name, ct)
                ?? throw new InvalidOperationException($"Realm role '{name}' does not exist in Keycloak."));
        }

        return roles;
    }
}

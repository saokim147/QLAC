using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.KeycloakAdmin;

namespace QLAC.Server.Modules.Identity.Commands;

/// <summary>
/// Replaces the business realm roles of one Keycloak user with <see cref="Roles"/>. Only roles in
/// <see cref="AssignUserRolesHandler.AssignableRoles"/> can be granted or revoked here; the
/// <c>admin</c> role is never touched, so a user's admin status survives the update.
/// </summary>
public sealed record AssignUserRoles(string UserId, IReadOnlyList<string> Roles);

/// <summary>Request body of <c>PUT /admin/users/{id}/roles</c>.</summary>
public sealed record AssignUserRolesRequest(IReadOnlyList<string>? Roles);

public sealed class AssignUserRolesValidator : AbstractValidator<AssignUserRoles>
{
    public AssignUserRolesValidator()
    {
        RuleFor(x => x.UserId).NotEmpty();
        RuleFor(x => x.Roles).NotNull();
        RuleForEach(x => x.Roles)
            .Must(role => !string.Equals(role?.Trim(), QlacRoles.Admin, StringComparison.OrdinalIgnoreCase))
            .WithErrorCode("AdminRoleNotAssignable")
            .WithMessage("The admin role cannot be assigned through user administration.")
            .Must(role => role is not null &&
                          (string.Equals(role.Trim(), QlacRoles.Admin, StringComparison.OrdinalIgnoreCase) ||
                           AssignUserRolesHandler.AssignableRoles.Contains(role.Trim(), StringComparer.OrdinalIgnoreCase)))
            .WithMessage($"Role must be one of: {string.Join(", ", AssignUserRolesHandler.AssignableRoles)}.");
    }
}

public static class AssignUserRolesHandler
{
    /// <summary>The realm roles an admin may grant or revoke; <c>admin</c> is deliberately excluded.</summary>
    public static IReadOnlyList<string> AssignableRoles { get; } = [QlacRoles.CatalogEditor, QlacRoles.CustodyOperator];

    /// <returns><c>false</c> when the user does not exist.</returns>
    public static async Task<bool> Handle(AssignUserRoles command, KeycloakAdminClient keycloak, CancellationToken ct)
    {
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

        var toAdd = AssignableRoles.Where(r => wanted.Contains(r) && !current.Contains(r)).ToList();
        var toRemove = AssignableRoles.Where(r => !wanted.Contains(r) && current.Contains(r)).ToList();

        if (toAdd.Count > 0)
        {
            await keycloak.AddRealmRolesAsync(user.Id, await ResolveAsync(keycloak, toAdd, ct), ct);
        }

        if (toRemove.Count > 0)
        {
            await keycloak.RemoveRealmRolesAsync(user.Id, await ResolveAsync(keycloak, toRemove, ct), ct);
        }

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

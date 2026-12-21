using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.KeycloakAdmin;

namespace QLAC.Server.Modules.Identity.Queries;

public sealed record UserDetail(
    string Id,
    string Username,
    string? FirstName,
    string? LastName,
    string? Email,
    bool Enabled,
    bool EmailVerified,
    DateTimeOffset? CreatedAt,
    IReadOnlyList<string> Roles,
    long? PrimaryCustodianId,
    IReadOnlyList<long> AllowedCustodianIds,
    bool IsOnboarded,
    IReadOnlyList<string> RequiredActions);

public sealed record GetUser(string Id);

public static class GetUserHandler
{
    public static async Task<UserDetail?> Handle(GetUser query, KeycloakAdminClient keycloak, CancellationToken ct)
    {
        var user = await keycloak.GetUserAsync(query.Id, ct);
        if (user is null)
        {
            return null;
        }

        var realmRoles = await keycloak.GetUserRealmRolesAsync(user.Id, ct);
        var roles = QlacRoles.All
            .Where(r => realmRoles.Any(m => string.Equals(m.Name, r, StringComparison.OrdinalIgnoreCase)))
            .ToList();
        var actor = UserActorProjection.ToActor(user, roles);

        return new UserDetail(
            user.Id,
            user.Username,
            user.FirstName,
            user.LastName,
            user.Email,
            user.Enabled,
            user.EmailVerified,
            user.CreatedTimestamp is { } ms ? DateTimeOffset.FromUnixTimeMilliseconds(ms) : null,
            roles,
            actor.PrimaryCustodianId,
            [.. actor.AllowedCustodianIds.Order()],
            actor.IsOnboarded,
            user.RequiredActions ?? []);
    }
}

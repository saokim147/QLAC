using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.KeycloakAdmin;
using QLAC.Server.Modules.Identity.Models;

namespace QLAC.Server.Modules.Identity.Queries;

public sealed record GetUser(string Id);

public static class GetUserHandler
{
    public static async Task<UserDetail?> Handle(
        GetUser query, KeycloakAdminClient keycloak, IRoleMatrixSource roleMatrix, CancellationToken ct)
    {
        var user = await keycloak.GetUserAsync(query.Id, ct);
        if (user is null)
        {
            return null;
        }

        var realmRoles = await keycloak.GetUserRealmRolesAsync(user.Id, ct);
        var matrix = roleMatrix.Current;
        var roles = matrix.AllRoles
            .Where(r => realmRoles.Any(m => string.Equals(m.Name, r, StringComparison.OrdinalIgnoreCase)))
            .ToList();
        var actor = UserActorProjection.ToActor(user, roles, matrix);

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
            actor.ViewableCustodianIds,
            actor.CustodianIdsByPermission(),
            actor.IsOnboarded,
            user.RequiredActions ?? []);
    }
}

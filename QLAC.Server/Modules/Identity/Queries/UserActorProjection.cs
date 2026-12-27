using System.Security.Claims;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.Models;

namespace QLAC.Server.Modules.Identity.Queries;

internal static class UserActorProjection
{
    public static ActorContext ToActor(KeycloakUser user, IEnumerable<string> realmRoles, RoleMatrix roleMatrix)
    {
        var claims = new List<Claim>
        {
            new(QlacClaimTypes.Subject, user.Id),
            new(QlacClaimTypes.Username, user.Username),
        };
        claims.AddRange(realmRoles.Select(role => new Claim(QlacClaimTypes.Role, role)));
        claims.AddRange(AttributeValues(user, QlacClaimTypes.CustodianId)
            .Take(1)
            .Select(value => new Claim(QlacClaimTypes.CustodianId, value)));
        claims.AddRange(AttributeValues(user, QlacClaimTypes.AllowedCustodianIds)
            .Select(value => new Claim(QlacClaimTypes.AllowedCustodianIds, value)));

        return ActorContextFactory.FromPrincipal(new ClaimsPrincipal(new ClaimsIdentity(claims, "KeycloakAdmin")), roleMatrix);
    }

    public static IEnumerable<string> AttributeValues(KeycloakUser user, string name) =>
        user.Attributes?.TryGetValue(name, out var values) == true ? values : [];
}

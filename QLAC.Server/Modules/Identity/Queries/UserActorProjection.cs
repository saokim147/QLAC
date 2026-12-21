using System.Security.Claims;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.KeycloakAdmin;

namespace QLAC.Server.Modules.Identity.Queries;

/// <summary>
/// Builds the <see cref="ActorContext"/> a Keycloak user would get at sign-in, so the admin views report
/// onboarding and custodian scope with exactly the rules the API enforces.
/// </summary>
internal static class UserActorProjection
{
    public static ActorContext ToActor(KeycloakUser user, IEnumerable<string> realmRoles)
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

        return ActorContextFactory.FromPrincipal(new ClaimsPrincipal(new ClaimsIdentity(claims, "KeycloakAdmin")));
    }

    public static IEnumerable<string> AttributeValues(KeycloakUser user, string name) =>
        user.Attributes?.TryGetValue(name, out var values) == true ? values : [];
}

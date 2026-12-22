using System.Globalization;
using System.Security.Claims;

namespace QLAC.BuildingBlocks.Auth;

public static class QlacRoles
{
    public const string CatalogEditor = "catalog_editor";
    public const string CustodyOperator = "custody_operator";
    public const string Admin = "admin";

    /// <summary>The realm roles QLAC understands; any other Keycloak role is ignored.</summary>
    public static IReadOnlyList<string> All { get; } = [Admin, CatalogEditor, CustodyOperator];
}

public static class QlacClaimTypes
{
    public const string Subject = "sub";
    public const string Username = "preferred_username";
    public const string DisplayName = "name";
    public const string Email = "email";
    public const string Role = "roles";
    public const string CustodianId = "custodian_id";
    public const string AllowedCustodianIds = "allowed_custodian_ids";
    public const string SessionId = "sid";
    public const string Expiration = "exp";
}

public sealed record ActorContext(
    bool IsAuthenticated,
    string? UserId,
    string? Username,
    string? DisplayName,
    string? Email,
    IReadOnlySet<string> Roles,
    long? PrimaryCustodianId,
    IReadOnlySet<long> AllowedCustodianIds,
    DateTimeOffset? AccessTokenExpiresAt = null,
    DateTimeOffset? RefreshTokenExpiresAt = null,
    bool IsSystemActor = false)
{
    public const long HeadquartersCustodianId = 1;

    public static ActorContext Anonymous { get; } = new(
        IsAuthenticated: false,
        UserId: null,
        Username: null,
        DisplayName: null,
        Email: null,
        Roles: new HashSet<string>(StringComparer.OrdinalIgnoreCase),
        PrimaryCustodianId: null,
        AllowedCustodianIds: new HashSet<long>());

    public static ActorContext System { get; } = new(
        IsAuthenticated: true,
        UserId: "system",
        Username: "system",
        DisplayName: "System",
        Email: null,
        Roles: new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            QlacRoles.CatalogEditor,
            QlacRoles.CustodyOperator
        },
        PrimaryCustodianId: HeadquartersCustodianId,
        AllowedCustodianIds: new HashSet<long> { HeadquartersCustodianId },
        IsSystemActor: true);

    /// <summary>Holder of the <c>admin</c> realm role: manages users and has every business permission.</summary>
    public bool IsAdmin => IsAuthenticated && Roles.Contains(QlacRoles.Admin);

    /// <summary>Holds at least one business role (<c>catalog_editor</c> or <c>custody_operator</c>).</summary>
    public bool HasBusinessRole =>
        IsAuthenticated && (Roles.Contains(QlacRoles.CatalogEditor) || Roles.Contains(QlacRoles.CustodyOperator));

    /// <summary>
    /// Sees and acts on every custodian. Roles decide what an actor may do, never where: every
    /// onboarded actor works across all custodians, so <see cref="AllowedCustodianIds"/> and
    /// <see cref="PrimaryCustodianId"/> only pick the default working custodian.
    /// </summary>
    public bool HasGlobalCustodianScope => IsSystemActor || IsAdmin || HasBusinessRole;

    /// <summary>May use business features: an admin, or the holder of a business role.</summary>
    public bool IsOnboarded => HasGlobalCustodianScope;

    public bool CanEditCatalog => IsSystemActor || IsAdmin || (IsAuthenticated && Roles.Contains(QlacRoles.CatalogEditor));

    public bool CanOperateCustody => IsSystemActor || IsAdmin || (IsAuthenticated && Roles.Contains(QlacRoles.CustodyOperator));

    public bool CanAccessCustodian(long custodianId) =>
        HasGlobalCustodianScope || AllowedCustodianIds.Contains(custodianId);

    public string RequireUsername() =>
        !string.IsNullOrWhiteSpace(Username)
            ? Username
            : throw new ForbiddenAccessException("Authenticated principal is missing a username claim.");
}

public interface ICurrentActorAccessor
{
    ActorContext Current { get; set; }
}

public sealed class ScopedCurrentActorAccessor : ICurrentActorAccessor
{
    private static readonly AsyncLocal<ActorContext?> AmbientActor = new();

    public ActorContext Current
    {
        get => AmbientActor.Value ?? ActorContext.Anonymous;
        set => AmbientActor.Value = value;
    }
}

public static class ActorContextFactory
{
    public static ActorContext FromPrincipal(
        ClaimsPrincipal? principal,
        DateTimeOffset? accessTokenExpiresAt = null,
        DateTimeOffset? refreshTokenExpiresAt = null)
    {
        if (principal?.Identity is not { IsAuthenticated: true })
        {
            return ActorContext.Anonymous;
        }

        var userId = FindFirstValue(principal, QlacClaimTypes.Subject, ClaimTypes.NameIdentifier);
        var username = FindFirstValue(principal, QlacClaimTypes.Username, ClaimTypes.Name, "username");
        var displayName = FindFirstValue(principal, QlacClaimTypes.DisplayName, "given_name") ?? username;
        var email = FindFirstValue(principal, QlacClaimTypes.Email, ClaimTypes.Email);

        var roles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        
        foreach (var claim in principal.Claims)
        {
            if ((string.Equals(claim.Type, QlacClaimTypes.Role, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(claim.Type, ClaimTypes.Role, StringComparison.OrdinalIgnoreCase)) &&
                QlacRoles.All.Contains(claim.Value.Trim(), StringComparer.OrdinalIgnoreCase))
            {
                roles.Add(claim.Value.Trim().ToLowerInvariant());
            }
        }

        var allowedCustodianIds = new HashSet<long>();
        foreach (var claim in principal.FindAll(QlacClaimTypes.AllowedCustodianIds))
        {
            if (long.TryParse(claim.Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed) && parsed > 0)
            {
                allowedCustodianIds.Add(parsed);
            }
        }

        long? primaryCustodianId = null;
        var primaryRaw = principal.FindFirst(QlacClaimTypes.CustodianId)?.Value;
        if (long.TryParse(primaryRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var primaryParsed) && primaryParsed > 0)
        {
            primaryCustodianId = primaryParsed;
            allowedCustodianIds.Add(primaryParsed);
        }
        else if (allowedCustodianIds.Count > 0)
        {
            primaryCustodianId = allowedCustodianIds.Min();
        }
        else if (roles.Count > 0)
        {
            // Any QLAC role works across every custodian; with none assigned, start at headquarters.
            primaryCustodianId = ActorContext.HeadquartersCustodianId;
        }

        if (accessTokenExpiresAt is null &&
            long.TryParse(principal.FindFirst(QlacClaimTypes.Expiration)?.Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var expSeconds))
        {
            accessTokenExpiresAt = DateTimeOffset.FromUnixTimeSeconds(expSeconds);
        }

        return new ActorContext(
            IsAuthenticated: true,
            UserId: userId,
            Username: username,
            DisplayName: displayName,
            Email: email,
            Roles: roles,
            PrimaryCustodianId: primaryCustodianId,
            AllowedCustodianIds: allowedCustodianIds,
            AccessTokenExpiresAt: accessTokenExpiresAt,
            RefreshTokenExpiresAt: refreshTokenExpiresAt);
    }

    private static string? FindFirstValue(ClaimsPrincipal principal, params string[] claimTypes)
    {
        foreach (var claimType in claimTypes)
        {
            var value = principal.FindFirst(claimType)?.Value;
            if (!string.IsNullOrWhiteSpace(value))
            {
                return value;
            }
        }

        return null;
    }
}

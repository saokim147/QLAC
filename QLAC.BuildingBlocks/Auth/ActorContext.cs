using System.Globalization;
using System.Security.Claims;

namespace QLAC.BuildingBlocks.Auth;

public static class QlacRoles
{
    public const string CatalogEditor = "catalog_editor";
    public const string CustodyOperator = "custody_operator";
    public const string Admin = "admin";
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
    RoleMatrix RoleMatrix,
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
        AllowedCustodianIds: new HashSet<long>(),
        RoleMatrix: RoleMatrix.Empty);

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
        RoleMatrix: RoleMatrix.Empty,
        IsSystemActor: true);

    public bool IsAdmin => IsAuthenticated && Roles.Contains(QlacRoles.Admin);

    public bool HasBusinessRole => IsAuthenticated && Roles.Any(RoleMatrix.IsBusinessRole);

    public bool ActsForAllCustodians => IsSystemActor || IsAdmin;

    public bool IsOnboarded => ActsForAllCustodians || (HasBusinessRole && AllowedCustodianIds.Count > 0);

    public bool ViewsAllCustodians => ViewReach == Reach.All;

    public IReadOnlyList<long> ViewableCustodianIds =>
        [.. RoleMatrix.Units.Ids.Union(AllowedCustodianIds).Where(CanViewCustodian).Order()];

    private Reach ViewReach =>
        AllowedCustodianIds.Contains(HeadquartersCustodianId)
            ? Reach.All
            : Permissions.GivingStockView.Max(ReachOf) ?? Reach.Own;

    public bool Can(string permission) => ReachOf(permission) is not null;

    public bool Can(string permission, long custodianId) =>
        ReachOf(permission) is { } reach && Covers(reach, custodianId);

    public bool CanViewCustodian(long custodianId) => Covers(ViewReach, custodianId);

    public IReadOnlyList<long> CustodianIdsFor(string permission) =>
        [.. RoleMatrix.Units.Ids.Union(AllowedCustodianIds).Where(id => Can(permission, id)).Order()];

    public IReadOnlyDictionary<string, IReadOnlyList<long>> CustodianIdsByPermission() =>
        Permissions.All.Where(permission => Can(permission)).ToDictionary(permission => permission, CustodianIdsFor);

    private Reach? ReachOf(string permission) =>
        ActsForAllCustodians ? Reach.All
        : IsAuthenticated ? RoleMatrix.ReachOf(Roles, permission)
        : null;

    private bool Covers(Reach reach, long custodianId) => reach switch
    {
        Reach.All => true,
        Reach.Below => AllowedCustodianIds.Any(own => RoleMatrix.Units.IsWithin(custodianId, own)),
        _ => AllowedCustodianIds.Contains(custodianId),
    };

    public string Require(string permission) =>
        Can(permission)
            ? RequireUsername()
            : throw new ForbiddenAccessException($"The {permission} permission is required.");

    public string Require(string permission, long custodianId)
    {
        var username = Require(permission);
        return Can(permission, custodianId)
            ? username
            : throw new ForbiddenAccessException($"Your {permission} permission does not cover this unit.");
    }

    public string RequireAdmin() =>
        IsAdmin ? RequireUsername() : throw new ForbiddenAccessException("Administrator access is required.");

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
        RoleMatrix roleMatrix,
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
                roleMatrix.IsKnownRole(claim.Value.Trim()))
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
        else if (roles.Contains(QlacRoles.Admin))
        {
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
            RoleMatrix: roleMatrix,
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

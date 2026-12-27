using System.Collections.Frozen;

namespace QLAC.BuildingBlocks.Auth;

public sealed class RoleMatrix
{
    private readonly FrozenDictionary<string, FrozenDictionary<string, Reach>> _grantsByRole;

    public RoleMatrix(IReadOnlyDictionary<string, IReadOnlyCollection<PermissionGrant>> grantsByRole, UnitTree units)
    {
        _grantsByRole = grantsByRole
            .Where(role => !IsAdmin(role.Key))
            .ToFrozenDictionary(
                role => role.Key,
                role => role.Value
                    .Where(grant => Permissions.All.Contains(grant.Permission))
                    .ToFrozenDictionary(grant => grant.Permission, grant => grant.Reach, StringComparer.Ordinal),
                StringComparer.OrdinalIgnoreCase);
        BusinessRoles = [.. grantsByRole.Keys.Where(role => !IsAdmin(role))];
        AllRoles = [QlacRoles.Admin, .. BusinessRoles];
        Units = units;
    }

    public static RoleMatrix Empty { get; } =
        new(new Dictionary<string, IReadOnlyCollection<PermissionGrant>>(), UnitTree.Empty);

    public UnitTree Units { get; }

    public IReadOnlyList<string> BusinessRoles { get; }

    public IReadOnlyList<string> AllRoles { get; }

    public bool IsBusinessRole(string role) => _grantsByRole.ContainsKey(role);

    public bool IsKnownRole(string role) => IsAdmin(role) || IsBusinessRole(role);

    public Reach? ReachOf(IEnumerable<string> roles, string permission) =>
        roles
            .Select(role => _grantsByRole.TryGetValue(role, out var grants) && grants.TryGetValue(permission, out var reach)
                ? reach
                : (Reach?)null)
            .Max();

    private static bool IsAdmin(string role) => string.Equals(role, QlacRoles.Admin, StringComparison.OrdinalIgnoreCase);
}

public interface IRoleMatrixSource
{
    RoleMatrix Current { get; }
}

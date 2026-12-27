using System.Collections.Frozen;

namespace QLAC.BuildingBlocks.Auth;

public sealed class RoleMatrix
{
    private readonly FrozenDictionary<string, FrozenSet<string>> _permissionsByRole;

    public RoleMatrix(IReadOnlyDictionary<string, IReadOnlyCollection<string>> permissionsByRole)
    {
        _permissionsByRole = permissionsByRole
            .Where(role => !IsAdmin(role.Key))
            .ToFrozenDictionary(
                role => role.Key,
                role => role.Value.Where(Permissions.All.Contains).ToFrozenSet(StringComparer.Ordinal),
                StringComparer.OrdinalIgnoreCase);
        BusinessRoles = [.. permissionsByRole.Keys.Where(role => !IsAdmin(role))];
        AllRoles = [QlacRoles.Admin, .. BusinessRoles];
    }

    public static RoleMatrix BuiltIn { get; } = new(new Dictionary<string, IReadOnlyCollection<string>>
    {
        [QlacRoles.CatalogEditor] = [Permissions.CatalogWrite],
        [QlacRoles.CustodyOperator] = [.. Permissions.All.Except([Permissions.CatalogWrite])],
    });

    public IReadOnlyList<string> BusinessRoles { get; }

    public IReadOnlyList<string> AllRoles { get; }

    public bool IsBusinessRole(string role) => _permissionsByRole.ContainsKey(role);

    public bool IsKnownRole(string role) => IsAdmin(role) || IsBusinessRole(role);

    public bool Grants(IEnumerable<string> roles, string permission) =>
        roles.Any(role => _permissionsByRole.TryGetValue(role, out var permissions) && permissions.Contains(permission));

    private static bool IsAdmin(string role) => string.Equals(role, QlacRoles.Admin, StringComparison.OrdinalIgnoreCase);
}

public interface IRoleMatrixSource
{
    RoleMatrix Current { get; }
}

public sealed class BuiltInRoleMatrixSource : IRoleMatrixSource
{
    public RoleMatrix Current => RoleMatrix.BuiltIn;
}

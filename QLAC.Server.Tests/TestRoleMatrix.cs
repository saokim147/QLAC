using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Tests;

internal static class TestRoleMatrix
{
    public static RoleMatrix BuiltIn { get; } = new(new Dictionary<string, IReadOnlyCollection<string>>
    {
        [QlacRoles.CatalogEditor] = [Permissions.CatalogWrite],
        [QlacRoles.CustodyOperator] = [.. Permissions.All.Except([Permissions.CatalogWrite])],
    });
}

internal sealed class BuiltInRoleMatrixSource : IRoleMatrixSource
{
    public RoleMatrix Current => TestRoleMatrix.BuiltIn;
}

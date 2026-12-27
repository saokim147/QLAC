using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Tests;

internal static class TestRoleMatrix
{
    public static UnitTree Units { get; } = new(new Dictionary<long, long?>
    {
        [1] = null,
        [2] = 1,
        [3] = 1,
        [4] = 1,
        [101] = 2,
        [102] = 3,
    });

    public static RoleMatrix BuiltIn { get; } = Of(
        (QlacRoles.CatalogEditor, [Own(Permissions.CatalogWrite)]),
        (QlacRoles.CustodyOperator,
        [
            Own(Permissions.StockReceive),
            Own(Permissions.StockRequest),
            Own(Permissions.StockAllocate),
            Own(Permissions.StockConfirm),
            Own(Permissions.StockRecall),
            Own(Permissions.SalesDeclare),
            new(Permissions.AgentsManage, Reach.Below),
            Own(Permissions.AgentStockTransfer),
        ]));

    public static RoleMatrix Of(params (string Role, PermissionGrant[] Grants)[] roles) =>
        new(roles.ToDictionary(r => r.Role, r => (IReadOnlyCollection<PermissionGrant>)r.Grants), Units);

    public static PermissionGrant Own(string permission) => new(permission, Reach.Own);
}

internal sealed class BuiltInRoleMatrixSource : IRoleMatrixSource
{
    public RoleMatrix Current => TestRoleMatrix.BuiltIn;
}

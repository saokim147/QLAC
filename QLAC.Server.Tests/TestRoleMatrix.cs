using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Tests;

internal static class TestRoleMatrix
{
    public static RoleMatrix BuiltIn { get; } = Of(
        (TestRoles.CatalogEditor, [Own(Permissions.CatalogWrite)]),
        (TestRoles.CustodyOperator,
        [
            Own(Permissions.StockReceive),
            Own(Permissions.StockRequest),
            Own(Permissions.StockAllocate),
            Own(Permissions.StockConfirm),
            Own(Permissions.StockRecall),
            Own(Permissions.SalesDeclare),
            new(Permissions.AgentsManage, Reach.Below),
            Own(Permissions.AgentStockTransfer),
            Own(Permissions.LossReport),
            Own(Permissions.LossApprove),
        ]));

    public static RoleMatrix Of(params (string Role, PermissionGrant[] Grants)[] roles) =>
        new(roles.ToDictionary(r => r.Role, r => (IReadOnlyCollection<PermissionGrant>)r.Grants), TestUnits.Tree);

    public static PermissionGrant Own(string permission) => new(permission, Reach.Own);
}

internal sealed class BuiltInRoleMatrixSource : IRoleMatrixSource
{
    public RoleMatrix Current => TestRoleMatrix.BuiltIn;
}

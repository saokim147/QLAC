using QLAC.BuildingBlocks.Auth;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Auth;

public sealed class RoleMatrixTests
{
    [Fact]
    public void Built_in_roles_hold_only_their_own_permissions()
    {
        foreach (var (role, granted) in new (string, string[])[]
        {
            (QlacRoles.CatalogEditor, [Permissions.CatalogWrite]),
            (QlacRoles.CustodyOperator, [.. Permissions.All.Except([Permissions.CatalogWrite, Permissions.StockView])]),
        })
        {
            var actor = TestActors.HqOfficer with { Roles = new HashSet<string> { role } };
            Assert.Equal(granted, Permissions.All.Where(permission => actor.Can(permission)));
            Assert.All(granted, permission => Assert.True(actor.Can(permission, Headquarters)));
            Assert.All(granted, permission => Assert.Equal(permission == Permissions.AgentsManage, actor.Can(permission, CompanyA)));
        }
    }

    [Fact]
    public void Admin_holds_every_permission_everywhere_even_with_an_empty_matrix()
    {
        var admin = TestActors.Admin with { RoleMatrix = TestRoleMatrix.Of() };

        Assert.All(Permissions.All, permission => Assert.True(admin.Can(permission, DepartmentA)));
        Assert.True(admin.IsOnboarded);
    }

    [Fact]
    public void A_role_missing_from_the_matrix_opens_nothing()
    {
        var actor = TestActors.HqOfficer with { RoleMatrix = TestRoleMatrix.Of() };

        Assert.False(actor.IsOnboarded);
        Assert.DoesNotContain(Permissions.All, permission => actor.Can(permission));
    }

    [Fact]
    public void A_role_without_permissions_is_onboarded_to_read_only()
    {
        var actor = TestActors.HqOfficer with
        {
            Roles = new HashSet<string> { "auditor" },
            RoleMatrix = TestRoleMatrix.Of(("auditor", [])),
        };

        Assert.True(actor.IsOnboarded);
        Assert.DoesNotContain(Permissions.All, permission => actor.Can(permission));
    }

    [Fact]
    public void The_matrix_cannot_redefine_admin_or_grant_unknown_permissions()
    {
        var matrix = TestRoleMatrix.Of(("admin", [TestRoleMatrix.Own(Permissions.CatalogWrite)]), ("clerk", [TestRoleMatrix.Own("made.up")]));

        Assert.Equal(["admin", "clerk"], matrix.AllRoles);
        Assert.Equal(["clerk"], matrix.BusinessRoles);
        Assert.Null(matrix.ReachOf(["admin"], Permissions.CatalogWrite));
        Assert.Null(matrix.ReachOf(["clerk"], "made.up"));
    }

    public static TheoryData<Reach, long[]> UnitsWithinReach => new()
    {
        { Reach.Own, [CompanyA] },
        { Reach.Below, [CompanyA, DepartmentA] },
        { Reach.All, All },
    };

    [Theory]
    [MemberData(nameof(UnitsWithinReach))]
    public void Reach_decides_which_units_a_permission_covers(Reach reach, long[] units)
    {
        var actor = CompanyAWith(("clerk", [new(Permissions.StockReceive, reach)]));

        Assert.Equal(units, actor.CustodianIdsFor(Permissions.StockReceive));
        Assert.Equal(units, actor.ViewableCustodianIds);
        Assert.Empty(actor.CustodianIdsFor(Permissions.StockRecall));
    }

    [Fact]
    public void The_wide_reach_of_one_role_never_widens_a_permission_of_another()
    {
        var actor = CompanyAWith(
            ("auditor", [new(Permissions.StockView, Reach.All)]),
            ("clerk", [new(Permissions.StockReceive, Reach.Own), new(Permissions.StockRecall, Reach.Own)]),
            ("supervisor", [new(Permissions.StockRecall, Reach.Below)]));

        Assert.Equal([CompanyA], actor.CustodianIdsFor(Permissions.StockReceive));
        Assert.Equal([CompanyA, DepartmentA], actor.CustodianIdsFor(Permissions.StockRecall));
        Assert.True(actor.ViewsAllCustodians);
    }

    [Fact]
    public void Managing_agents_or_templates_of_other_units_does_not_open_their_warehouses()
    {
        var actor = CompanyAWith(
            ("clerk", [new(Permissions.AgentsManage, Reach.All), new(Permissions.CatalogWrite, Reach.All)]));

        Assert.True(actor.Can(Permissions.AgentsManage, CompanyB));
        Assert.Equal([CompanyA], actor.ViewableCustodianIds);
    }

    private static ActorContext CompanyAWith(params (string Role, PermissionGrant[] Grants)[] roles) =>
        TestActors.CompanyAOperator with
        {
            Roles = roles.Select(r => r.Role).ToHashSet(),
            RoleMatrix = TestRoleMatrix.Of(roles),
        };
}

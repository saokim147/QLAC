using QLAC.BuildingBlocks.Auth;
using Xunit;

namespace QLAC.Server.Tests.Auth;

public sealed class RoleMatrixTests
{
    [Fact]
    public void Built_in_roles_hold_only_their_own_permissions()
    {
        foreach (var (role, granted) in new (string, string[])[]
        {
            (QlacRoles.CatalogEditor, [Permissions.CatalogWrite]),
            (QlacRoles.CustodyOperator, [.. Permissions.All.Except([Permissions.CatalogWrite])]),
        })
        {
            var actor = TestActors.HqOfficer with { Roles = new HashSet<string> { role } };
            Assert.Equal(granted, Permissions.All.Where(permission => actor.Can(permission)));
            Assert.All(granted, permission => Assert.True(actor.Can(permission, 1)));
            Assert.All(granted, permission => Assert.False(actor.Can(permission, 2)));
        }
    }

    [Fact]
    public void Admin_holds_every_permission_everywhere_even_with_an_empty_matrix()
    {
        var admin = TestActors.Admin with { RoleMatrix = Matrix([]) };

        Assert.All(Permissions.All, permission => Assert.True(admin.Can(permission, 101)));
        Assert.True(admin.IsOnboarded);
    }

    [Fact]
    public void A_role_missing_from_the_matrix_opens_nothing()
    {
        var actor = TestActors.HqOfficer with { RoleMatrix = Matrix([]) };

        Assert.False(actor.IsOnboarded);
        Assert.DoesNotContain(Permissions.All, permission => actor.Can(permission));
    }

    [Fact]
    public void A_role_without_permissions_is_onboarded_to_read_only()
    {
        var actor = TestActors.HqOfficer with
        {
            Roles = new HashSet<string> { "auditor" },
            RoleMatrix = Matrix(new() { ["auditor"] = [] }),
        };

        Assert.True(actor.IsOnboarded);
        Assert.DoesNotContain(Permissions.All, permission => actor.Can(permission));
    }

    [Fact]
    public void The_matrix_cannot_redefine_admin_or_grant_unknown_permissions()
    {
        var matrix = Matrix(new() { ["admin"] = [Permissions.CatalogWrite], ["clerk"] = ["made.up"] });

        Assert.Equal(["admin", "clerk"], matrix.AllRoles);
        Assert.Equal(["clerk"], matrix.BusinessRoles);
        Assert.False(matrix.Grants(["admin"], Permissions.CatalogWrite));
        Assert.False(matrix.Grants(["clerk"], "made.up"));
    }

    private static RoleMatrix Matrix(Dictionary<string, IReadOnlyCollection<string>> roles) => new(roles);
}

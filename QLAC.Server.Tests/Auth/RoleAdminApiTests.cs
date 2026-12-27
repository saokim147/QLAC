using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.Server.Modules.Identity.Data;
using QLAC.Server.Modules.Identity.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Auth;

public sealed class RoleAdminApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private const string RolesUrl = "/api/v1/admin/roles";
    private PostgresTestDatabase _db = null!;
    private HttpClient _admin = null!;

    public async Task InitializeAsync()
    {
        _db = await PostgresTestDatabase.CreateAsync();
        _admin = host.CreateActorClient(_db, TestActors.Admin);
    }

    public async Task DisposeAsync()
    {
        _admin.Dispose();
        await _db.DisposeAsync();
    }

    [Fact]
    public async Task Migration_fills_the_table_with_the_roles_that_were_fixed_in_code()
    {
        var roles = await ListRolesAsync();

        Assert.Equal([TestRoles.CatalogEditor, TestRoles.CustodyOperator], roles.Select(r => r.Name));
        foreach (var role in roles)
        {
            Assert.Equal(
                Permissions.All.Order(StringComparer.Ordinal)
                    .Where(p => TestRoleMatrix.BuiltIn.ReachOf([role.Name], p) is not null)
                    .Select(p => new PermissionGrant(p, TestRoleMatrix.BuiltIn.ReachOf([role.Name], p)!.Value)),
                role.Permissions);
        }
    }

    [Fact]
    public async Task Saving_a_role_applies_at_once_records_the_change_and_refuses_a_second_save_of_the_same_version()
    {
        var before = (await ListRolesAsync()).Single(r => r.Name == TestRoles.CatalogEditor);
        PermissionGrant[] permissions = [new(Permissions.CatalogWrite, Reach.All), new(Permissions.StockReceive, Reach.Below)];
        var update = new { label = "Biên tập", permissions, version = before.Version };

        var saved = await _admin.PutAsJsonAsync($"{RolesUrl}/{before.Name}", update);
        var second = await _admin.PutAsJsonAsync($"{RolesUrl}/{before.Name}", update);

        Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        var after = (await ListRolesAsync()).Single(r => r.Name == before.Name);
        Assert.Equal("Biên tập", after.Label);
        Assert.Equal(permissions, after.Permissions);
        Assert.Equal(before.Version + 1, after.Version);

        var matrix = host.Services.GetRequiredService<DatabaseRoleMatrixSource>().Current;
        Assert.Equal(Reach.Below, matrix.ReachOf([before.Name], Permissions.StockReceive));
        Assert.Null(matrix.ReachOf([before.Name], Permissions.StockRecall));
        Assert.Equal([CompanyA, DepartmentA], matrix.Units.GetSubtree(CompanyA));

        await using var db = _db.CreateIdentityContext();
        var change = await db.Changes.SingleAsync();
        Assert.Equal(AccessChangeKind.RoleUpdated, change.Kind);
        Assert.Equal(before.Name, change.Subject);
        Assert.Equal(TestActors.Admin.Username, change.ChangedBy);
        Assert.Equal(before.Label, change.LabelBefore);
        Assert.Equal("Biên tập", change.LabelAfter);
        Assert.Equal(["catalog.write:OWN"], change.EntriesBefore);
        Assert.Equal(["catalog.write:ALL", "stock.receive:BELOW"], change.EntriesAfter);
    }

    [Fact]
    public async Task Two_saves_at_the_same_moment_let_only_one_through()
    {
        var role = (await ListRolesAsync())[0];

        var statuses = await Task.WhenAll(Permissions.All.Take(4).Select(async permission =>
            (await _admin.PutAsJsonAsync($"{RolesUrl}/{role.Name}",
                new { label = role.Label, permissions = new[] { new PermissionGrant(permission, Reach.All) }, version = role.Version })).StatusCode));

        Assert.Single(statuses, HttpStatusCode.NoContent);
        Assert.Equal(3, statuses.Count(s => s == HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task Invalid_roles_are_refused_and_admin_cannot_be_edited_or_recreated()
    {
        var existing = await ListRolesAsync();
        var version = existing[0].Version;
        Assert.Equal(HttpStatusCode.BadRequest, await CreateAsync("Kho Miền Nam", []));
        Assert.Equal(HttpStatusCode.BadRequest, await CreateAsync("stock_clerk", [new("stock.everything", Reach.Own)]));
        Assert.Equal(HttpStatusCode.BadRequest,
            await CreateAsync("stock_clerk", [new(Permissions.StockReceive, Reach.Own), new(Permissions.StockReceive, Reach.All)]));
        Assert.Equal(HttpStatusCode.BadRequest, await CreateAsync("stock_clerk", [new(Permissions.StockView, Reach.Own)]));
        Assert.Equal(HttpStatusCode.Conflict, await CreateAsync(QlacRoles.Admin, [new(Permissions.StockReceive, Reach.Own)]));
        Assert.Equal(HttpStatusCode.Conflict, await CreateAsync(TestRoles.CatalogEditor, []));
        Assert.Equal(HttpStatusCode.NotFound,
            (await _admin.PutAsJsonAsync($"{RolesUrl}/{QlacRoles.Admin}",
                new { label = "Admin", permissions = Array.Empty<string>(), version })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _admin.DeleteAsync($"{RolesUrl}/{QlacRoles.Admin}?expectedVersion={version}")).StatusCode);

        await using var db = _db.CreateIdentityContext();
        Assert.Equal(existing.Length, await db.Roles.CountAsync());
        Assert.Empty(await db.Changes.ToListAsync());
    }

    [Fact]
    public async Task Only_an_administrator_reaches_the_role_screen()
    {
        using var officer = host.CreateActorClient(_db, TestActors.HqOfficer);
        var existing = (await ListRolesAsync())[0];
        var role = new { name = "stock_clerk", label = "Kho", permissions = Array.Empty<string>(), version = existing.Version };

        HttpResponseMessage[] responses =
        [
            await officer.GetAsync(RolesUrl),
            await officer.GetAsync("/api/v1/admin/access-changes"),
            await officer.PostAsJsonAsync(RolesUrl, role),
            await officer.PutAsJsonAsync($"{RolesUrl}/{existing.Name}", role),
            await officer.DeleteAsync($"{RolesUrl}/{existing.Name}?expectedVersion={existing.Version}"),
        ];

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode));
    }

    private async Task<HttpStatusCode> CreateAsync(string name, PermissionGrant[] permissions) =>
        (await _admin.PostAsJsonAsync(RolesUrl, new { name, label = "Vai trò", permissions })).StatusCode;

    private async Task<RoleView[]> ListRolesAsync() =>
        (await _admin.GetFromJsonAsync<ApiResponse<RoleView[]>>(RolesUrl))!.Data!;
}

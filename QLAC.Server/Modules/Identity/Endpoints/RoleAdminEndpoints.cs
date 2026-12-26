using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Identity.Commands;
using QLAC.Server.Modules.Identity.Data;
using QLAC.Server.Modules.Identity.Queries;
using Wolverine;

namespace QLAC.Server.Modules.Identity.Endpoints;

public sealed class RoleAdminEndpoints : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/admin")
            .RequireAuthorization(AuthPolicies.UserAdmin)
            .AddEndpointFilter(IdentityErrors.MapAsync);

        admin.MapGet("/roles", async (IMessageBus bus, CancellationToken ct) =>
                ApiResponses.Ok(await bus.InvokeAsync<RoleView[]>(new ListRoles(), ct)));
        admin.MapPost("/roles", CreateRole)
            .Produces<ApiResponse<string>>(StatusCodes.Status201Created);
        admin.MapPut("/roles/{name}", UpdateRole)
            .Produces(StatusCodes.Status204NoContent);
        admin.MapDelete("/roles/{name}", DeleteRole)
            .Produces(StatusCodes.Status204NoContent);
        admin.MapGet("/access-changes", ListAccessChanges)
            .Produces<ApiResponse<PagedList<AccessChange>>>();
    }

    private static async Task<IResult> CreateRole(CreateRole request, IMessageBus bus, CancellationToken ct)
    {
        var name = await bus.InvokeAsync<string>(request, ct);
        return ApiResponses.Created($"/api/v1/admin/roles/{name}", name, "Role created.");
    }

    private static async Task<IResult> UpdateRole(string name, UpdateRoleRequest request, IMessageBus bus, CancellationToken ct) =>
        ApiResponses.Changed(
            await bus.InvokeAsync<bool>(new UpdateRole(name, request.Label, request.Permissions, request.Version), ct), "Role");

    private static async Task<IResult> DeleteRole(string name, int expectedVersion, IMessageBus bus, CancellationToken ct) =>
        ApiResponses.Changed(await bus.InvokeAsync<bool>(new DeleteRole(name, expectedVersion), ct), "Role");

    private static async Task<IResult> ListAccessChanges(
        [AsParameters] ListAccessChanges query, IMessageBus bus, CancellationToken ct) =>
        ApiResponses.Ok(await bus.InvokeAsync<PagedList<AccessChange>>(query, ct));
}

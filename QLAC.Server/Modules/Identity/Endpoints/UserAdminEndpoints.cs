using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Identity.Commands;
using QLAC.Server.Modules.Identity.Models;
using Wolverine;

namespace QLAC.Server.Modules.Identity.Endpoints;

public sealed class UserAdminEndpoints : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        var users = app.MapGroup("/admin/users")
            .RequireAuthorization(AuthPolicies.UserAdmin)
            .AddEndpointFilter(IdentityErrors.MapAsync);

        users.MapGet("", ListUsers)
            .Produces<ApiResponse<PagedList<UserSummary>>>();
        users.MapGet("/{id}", GetUser)
            .Produces<ApiResponse<UserDetail>>();
        users.MapPut("/{id}/roles", AssignRoles)
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ApiResponse<object>>(StatusCodes.Status400BadRequest)
            .Produces<ApiResponse<object>>(StatusCodes.Status404NotFound);
        users.MapPut("/{id}/custodian", AssignCustodian)
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ApiResponse<object>>(StatusCodes.Status400BadRequest)
            .Produces<ApiResponse<object>>(StatusCodes.Status404NotFound);
    }

    private static async Task<IResult> ListUsers(
        [AsParameters] Queries.ListUsers query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var page = await bus.InvokeAsync<PagedList<UserSummary>>(query, ct);
        return ApiResponses.Ok(page);
    }

    private static async Task<IResult> GetUser(
        string id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var user = await bus.InvokeAsync<UserDetail?>(new Queries.GetUser(id), ct);
        return ApiResponses.Found(user, "User");
    }

    private static async Task<IResult> AssignRoles(
        string id,
        AssignUserRolesRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new AssignUserRoles(id, request.Roles!), ct);
        return ApiResponses.Changed(found, "User");
    }

    private static async Task<IResult> AssignCustodian(
        string id,
        AssignUserCustodianRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new AssignUserCustodian(id, request.CustodianId), ct);
        return ApiResponses.Changed(found, "User");
    }
}

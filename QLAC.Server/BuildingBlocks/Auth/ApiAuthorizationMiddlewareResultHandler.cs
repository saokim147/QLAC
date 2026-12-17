using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using QLAC.Server.BuildingBlocks.Endpoint;

namespace QLAC.Server.BuildingBlocks.Auth;

/// <summary>
/// Converts 401/403 authorization failures on API routes into JSON <see cref="ApiResponse{T}"/> envelopes
/// rather than browser HTML redirects.
/// </summary>
public sealed class ApiAuthorizationMiddlewareResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler _fallback = new();

    public async Task HandleAsync(
        RequestDelegate next,
        HttpContext context,
        AuthorizationPolicy policy,
        PolicyAuthorizationResult authorizeResult)
    {
        if (authorizeResult.Succeeded || !context.Request.Path.StartsWithSegments("/api"))
        {
            await _fallback.HandleAsync(next, context, policy, authorizeResult);
            return;
        }

        if (authorizeResult.Challenged)
        {
            await ApiResponses.Error(StatusCodes.Status401Unauthorized, "Authentication required.")
                .ExecuteAsync(context);
            return;
        }

        if (authorizeResult.Forbidden)
        {
            await ApiResponses.Error(
                StatusCodes.Status403Forbidden,
                "You do not have permission or unit assignment to perform this action.")
                .ExecuteAsync(context);
            return;
        }

        await _fallback.HandleAsync(next, context, policy, authorizeResult);
    }
}

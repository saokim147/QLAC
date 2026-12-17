using Microsoft.AspNetCore.Antiforgery;
using QLAC.Server.BuildingBlocks.Endpoint;

namespace QLAC.Server.BuildingBlocks.Auth;

/// <summary>
/// Enforces <c>X-CSRF-TOKEN</c> on mutating API calls authenticated via BFF cookies;
/// stateless Bearer JWT clients are exempt.
/// </summary>
public sealed class CsrfValidationFilter(IAntiforgery antiforgery) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var httpContext = context.HttpContext;
        if (HttpMethods.IsGet(httpContext.Request.Method) ||
            HttpMethods.IsHead(httpContext.Request.Method) ||
            HttpMethods.IsOptions(httpContext.Request.Method))
        {
            return await next(context);
        }

        if (httpContext.User.Identity is not { IsAuthenticated: true })
        {
            return await next(context);
        }

        // Stateless Bearer JWT clients and test-header clients do not rely on ambient browser cookies.
        var isBearer = httpContext.Request.Headers.Authorization.Any(h =>
            h is not null && h.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase));
        if (isBearer || string.Equals(httpContext.User.Identity.AuthenticationType, "TestAuth", StringComparison.Ordinal))
        {
            return await next(context);
        }

        try
        {
            await antiforgery.ValidateRequestAsync(httpContext);
        }
        catch (AntiforgeryValidationException)
        {
            return ApiResponses.Error(
                StatusCodes.Status403Forbidden,
                "Missing or invalid CSRF token.");
        }

        return await next(context);
    }
}

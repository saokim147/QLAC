using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;

namespace QLAC.Server.Modules.Identity.Endpoints;

internal static class IdentityErrors
{
    public static async ValueTask<object?> MapAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        try
        {
            return await next(context);
        }
        catch (ValidationException ex)
        {
            return ApiResponses.Error(StatusCodes.Status400BadRequest, "Validation failed.",
                [.. ex.Errors.Select(e => new ApiError(e.PropertyName, e.ErrorCode, e.ErrorMessage))]);
        }
        catch (ForbiddenAccessException ex)
        {
            return ApiResponses.Error(StatusCodes.Status403Forbidden, ex.Message);
        }
        catch (IdentityConflictException ex)
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, ex.Message);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, IdentityConflictException.RoleNameTaken);
        }
        catch (Exception ex) when (ex is HttpRequestException or InvalidOperationException)
        {
            context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>()
                .CreateLogger(typeof(IdentityErrors))
                .LogError(ex, "Keycloak admin API call failed.");
            return ApiResponses.Error(StatusCodes.Status502BadGateway, "The identity provider could not be reached.");
        }
    }
}

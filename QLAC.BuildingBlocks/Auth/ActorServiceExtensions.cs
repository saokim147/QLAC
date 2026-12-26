using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace QLAC.BuildingBlocks.Auth;

public static class ActorServiceExtensions
{
    public static IServiceCollection AddQlacActorServices(this IServiceCollection services)
    {
        services.TryAddSingleton(TimeProvider.System);
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentActorAccessor, ScopedCurrentActorAccessor>();
        services.AddScoped<CsrfValidationFilter>();

        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-CSRF-TOKEN";
            options.Cookie.Name = ".QLAC.Antiforgery";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        });

        services.AddSingleton<IAuthorizationMiddlewareResultHandler, ApiAuthorizationMiddlewareResultHandler>();

        services.TryAddSingleton<IRoleMatrixSource, BuiltInRoleMatrixSource>();
        services.AddSingleton<IAuthorizationHandler, ActorRequirementHandler>();
        var authorization = services.AddAuthorizationBuilder()
            .AddActorPolicy(AuthPolicies.OnboardedUser, actor => actor.IsOnboarded)
            .AddActorPolicy(AuthPolicies.UserAdmin, actor => actor.IsAdmin);
        foreach (var permission in Permissions.All)
        {
            authorization.AddActorPolicy(permission, actor => actor.Can(permission));
        }

        return services;
    }

    private static AuthorizationBuilder AddActorPolicy(
        this AuthorizationBuilder authorization, string name, Func<ActorContext, bool> isAllowed) =>
        authorization.AddPolicy(name, policy => policy
            .RequireAuthenticatedUser()
            .AddRequirements(new ActorRequirement(isAllowed)));

    public static IApplicationBuilder UseQlacActorHydration(this IApplicationBuilder app)
    {
        return app.Use(async (context, next) =>
        {
            var accessor = context.RequestServices.GetRequiredService<ICurrentActorAccessor>();
            DateTimeOffset? accessExpiresAt = null;
            DateTimeOffset? refreshExpiresAt = null;

            if (context.User.Identity is { IsAuthenticated: true })
            {
                var isBearer = context.Request.Headers.Authorization.Any(h =>
                    h is not null && h.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase));
                if (!isBearer)
                {
                    var authResult = await context.AuthenticateAsync(AuthSchemes.Cookie);
                    if (AuthTokenProperties.TryGetTimestamp(authResult.Properties, AuthTokenProperties.ExpiresAt, out var parsedAccess))
                    {
                        accessExpiresAt = parsedAccess;
                    }

                    if (AuthTokenProperties.TryGetTimestamp(authResult.Properties, AuthTokenProperties.RefreshExpiresAt, out var parsedRefresh))
                    {
                        refreshExpiresAt = parsedRefresh;
                    }
                }
            }

            accessor.Current = ActorContextFactory.FromPrincipal(
                context.User,
                context.RequestServices.GetRequiredService<IRoleMatrixSource>().Current,
                accessExpiresAt,
                refreshExpiresAt);
            try
            {
                await next();
            }
            finally
            {
                accessor.Current = ActorContext.Anonymous;
            }
        });
    }
}

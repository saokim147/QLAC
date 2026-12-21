using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace QLAC.BuildingBlocks.Auth;

public static class ActorServiceExtensions
{
    /// <summary>
    /// Registers cross-cutting actor services: the current-actor accessor, antiforgery,
    /// the API authorization result handler, and module authorization policies.
    /// </summary>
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

        services.AddAuthorizationBuilder()
            .AddPolicy(AuthPolicies.OnboardedUser, policy =>
            {
                policy.RequireAuthenticatedUser();
                policy.RequireAssertion(ctx => ActorContextFactory.FromPrincipal(ctx.User).IsOnboarded);
            })
            .AddPolicy(AuthPolicies.CatalogWrite, policy =>
            {
                policy.RequireAuthenticatedUser();
                policy.RequireAssertion(ctx => ActorContextFactory.FromPrincipal(ctx.User).CanEditCatalog);
            })
            .AddPolicy(AuthPolicies.CustodyWrite, policy =>
            {
                policy.RequireAuthenticatedUser();
                policy.RequireAssertion(ctx => ActorContextFactory.FromPrincipal(ctx.User).CanOperateCustody);
            })
            .AddPolicy(AuthPolicies.UserAdmin, policy =>
            {
                policy.RequireAuthenticatedUser();
                policy.RequireAssertion(ctx => ActorContextFactory.FromPrincipal(ctx.User).IsAdmin);
            });

        return services;
    }

    /// <summary>
    /// Hydrates <see cref="ICurrentActorAccessor"/> from the authenticated principal (plus BFF cookie
    /// token expiry timestamps for browser sessions) for the duration of the request.
    /// </summary>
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

            accessor.Current = ActorContextFactory.FromPrincipal(context.User, accessExpiresAt, refreshExpiresAt);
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

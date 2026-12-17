using System.Globalization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using QLAC.Server.BuildingBlocks.Endpoint;

namespace QLAC.Server.BuildingBlocks.Auth;

public static class AuthExtensions
{
    public static IServiceCollection AddQlacAuthentication(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.TryAddSingleton(TimeProvider.System);
        services.Configure<AuthOptions>(configuration.GetSection(AuthOptions.SectionName));
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentActorAccessor, ScopedCurrentActorAccessor>();
        services.AddScoped<CookieTokenRefreshService>();
        services.AddScoped<CsrfValidationFilter>();
        services.AddHttpClient(CookieTokenRefreshService.HttpClientName);

        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-CSRF-TOKEN";
            options.Cookie.Name = ".QLAC.Antiforgery";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        });

        services.AddAuthentication(options =>
        {
            options.DefaultScheme = AuthSchemes.Smart;
            options.DefaultChallengeScheme = AuthSchemes.Oidc;
            options.DefaultSignInScheme = AuthSchemes.Cookie;
            options.DefaultSignOutScheme = AuthSchemes.Cookie;
        })
        .AddPolicyScheme(AuthSchemes.Smart, "Cookie or Bearer JWT", options =>
        {
            options.ForwardDefaultSelector = context =>
            {
                var authHeader = context.Request.Headers.Authorization.FirstOrDefault();
                return authHeader is not null && authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
                    ? AuthSchemes.Bearer
                    : AuthSchemes.Cookie;
            };
        })
        .AddCookie(AuthSchemes.Cookie)
        .AddOpenIdConnect(AuthSchemes.Oidc, _ => { })
        .AddJwtBearer(AuthSchemes.Bearer, _ => { });

        services.AddOptions<CookieAuthenticationOptions>(AuthSchemes.Cookie)
            .Configure<IOptionsMonitor<AuthOptions>>((cookie, authOptions) =>
            {
                var opts = authOptions.CurrentValue;
                cookie.Cookie.Name = opts.CookieName;
                cookie.Cookie.HttpOnly = true;
                cookie.Cookie.SameSite = SameSiteMode.Lax;
                cookie.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
                cookie.SlidingExpiration = false;
                cookie.Events = new CookieAuthenticationEvents
                {
                    OnValidatePrincipal = context =>
                        context.HttpContext.RequestServices
                            .GetRequiredService<CookieTokenRefreshService>()
                            .ValidateOrRefreshAsync(context),
                    OnRedirectToLogin = async context =>
                    {
                        if (context.Request.Path.StartsWithSegments("/api"))
                        {
                            await ApiResponses.Error(StatusCodes.Status401Unauthorized, "Authentication required.")
                                .ExecuteAsync(context.HttpContext);
                            return;
                        }

                        context.Response.Redirect(context.RedirectUri);
                    },
                    OnRedirectToAccessDenied = async context =>
                    {
                        if (context.Request.Path.StartsWithSegments("/api"))
                        {
                            await ApiResponses.Error(
                                StatusCodes.Status403Forbidden,
                                "You do not have permission or unit assignment to perform this action.")
                                .ExecuteAsync(context.HttpContext);
                            return;
                        }

                        context.Response.Redirect(context.RedirectUri);
                    }
                };
            });

        services.AddOptions<OpenIdConnectOptions>(AuthSchemes.Oidc)
            .Configure<IOptionsMonitor<AuthOptions>, TimeProvider>((oidc, authOptions, timeProvider) =>
            {
                var opts = authOptions.CurrentValue;
                if (!string.IsNullOrWhiteSpace(opts.RealmAuthority))
                {
                    oidc.Authority = opts.RealmAuthority;
                }

                oidc.ClientId = opts.ClientId;
                oidc.ClientSecret = opts.ClientSecret;
                oidc.RequireHttpsMetadata = opts.RequireHttpsMetadata;
                oidc.SignInScheme = AuthSchemes.Cookie;
                oidc.ResponseType = OpenIdConnectResponseType.Code;
                oidc.UsePkce = true;
                oidc.PushedAuthorizationBehavior = PushedAuthorizationBehavior.Disable;
                oidc.SaveTokens = true;
                oidc.GetClaimsFromUserInfoEndpoint = true;
                oidc.MapInboundClaims = false;
                oidc.CallbackPath = "/api/auth/signin-oidc";
                oidc.SignedOutCallbackPath = "/api/auth/signout-callback-oidc";
                oidc.Scope.Clear();
                oidc.Scope.Add("openid");
                oidc.Scope.Add("profile");
                oidc.Scope.Add("email");

                oidc.TokenValidationParameters = new TokenValidationParameters
                {
                    NameClaimType = QlacClaimTypes.Username,
                    RoleClaimType = QlacClaimTypes.Role,
                    ValidateIssuer = true,
                    ClockSkew = TimeSpan.FromSeconds(Math.Max(0, opts.ClockSkewSeconds))
                };

                oidc.Events = new OpenIdConnectEvents
                {
                    OnRedirectToIdentityProvider = context =>
                    {
                        if (context.Properties.Items.TryGetValue(AuthTokenProperties.RegisterFlag, out var isRegister) &&
                            string.Equals(isRegister, "true", StringComparison.OrdinalIgnoreCase) &&
                            context.ProtocolMessage.IssuerAddress is { } issuer &&
                            issuer.EndsWith("/protocol/openid-connect/auth", StringComparison.OrdinalIgnoreCase))
                        {
                            context.ProtocolMessage.IssuerAddress =
                                string.Concat(issuer.AsSpan(0, issuer.Length - "/auth".Length), "/registrations");
                        }

                        return Task.CompletedTask;
                    },
                    OnTokenResponseReceived = context =>
                    {
                        var now = timeProvider.GetUtcNow();
                        if (long.TryParse(context.TokenEndpointResponse.ExpiresIn, NumberStyles.Integer, CultureInfo.InvariantCulture, out var expiresIn) &&
                            expiresIn > 0 &&
                            context.Properties is not null)
                        {
                            context.Properties.Items[AuthTokenProperties.ExpiresAt] =
                                now.AddSeconds(expiresIn).ToString("O", CultureInfo.InvariantCulture);
                        }

                        if (context.TokenEndpointResponse.Parameters.TryGetValue("refresh_expires_in", out var refreshExpiresRaw) &&
                            long.TryParse(refreshExpiresRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var refreshExpiresIn) &&
                            refreshExpiresIn > 0 &&
                            context.Properties is not null)
                        {
                            var refreshExpiresAt = now.AddSeconds(refreshExpiresIn);
                            context.Properties.Items[AuthTokenProperties.RefreshExpiresAt] =
                                refreshExpiresAt.ToString("O", CultureInfo.InvariantCulture);
                            context.Properties.ExpiresUtc = refreshExpiresAt;
                            context.Properties.IsPersistent = true;
                        }

                        return Task.CompletedTask;
                    },
                    OnRedirectToIdentityProviderForSignOut = async context =>
                    {
                        if (string.IsNullOrEmpty(context.ProtocolMessage.IdTokenHint))
                        {
                            context.ProtocolMessage.IdTokenHint =
                                await context.HttpContext.GetTokenAsync(AuthSchemes.Cookie, AuthTokenProperties.IdToken);
                        }
                    }
                };
            });

        services.AddOptions<JwtBearerOptions>(AuthSchemes.Bearer)
            .Configure<IOptionsMonitor<AuthOptions>>((jwt, authOptions) =>
            {
                var opts = authOptions.CurrentValue;
                if (!string.IsNullOrWhiteSpace(opts.RealmAuthority))
                {
                    jwt.Authority = opts.RealmAuthority;
                }

                jwt.RequireHttpsMetadata = opts.RequireHttpsMetadata;
                jwt.MapInboundClaims = false;
                jwt.TokenValidationParameters = new TokenValidationParameters
                {
                    NameClaimType = QlacClaimTypes.Username,
                    RoleClaimType = QlacClaimTypes.Role,
                    ValidateIssuer = true,
                    ValidateAudience = false,
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromSeconds(Math.Max(0, opts.ClockSkewSeconds))
                };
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
            });

        return services;
    }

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
                    if (CookieTokenRefreshService.TryGetTimestamp(authResult.Properties, AuthTokenProperties.ExpiresAt, out var parsedAccess))
                    {
                        accessExpiresAt = parsedAccess;
                    }

                    if (CookieTokenRefreshService.TryGetTimestamp(authResult.Properties, AuthTokenProperties.RefreshExpiresAt, out var parsedRefresh))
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

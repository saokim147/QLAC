using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;

namespace QLAC.Server.Modules.Identity.Endpoints;

public sealed record CurrentUserResponse(
    bool IsAuthenticated,
    string? UserId,
    string? Username,
    string? DisplayName,
    string? Email,
    IReadOnlyList<string> Roles,
    long? PrimaryCustodianId,
    IReadOnlyList<long> AllowedCustodianIds,
    bool IsOnboarded,
    bool CanEditCatalog,
    bool CanOperateCustody,
    bool IsAdmin,
    DateTimeOffset? AccessTokenExpiresAt,
    DateTimeOffset? RefreshTokenExpiresAt,
    string? CsrfToken);

public sealed record LogoutResponse(string? LogoutUrl);

public sealed class AuthEndpoints : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/auth");

        auth.MapGet("/me", GetCurrentUser)
            .AllowAnonymous()
            .Produces<ApiResponse<CurrentUserResponse>>();

        auth.MapGet("/login", LoginOidc)
            .AllowAnonymous();

        auth.MapGet("/register", RegisterOidc)
            .AllowAnonymous();

        auth.MapPost("/logout", Logout)
            .RequireAuthorization()
            .Produces<ApiResponse<LogoutResponse>>();
    }

    private static IResult GetCurrentUser(
        HttpContext httpContext,
        ICurrentActorAccessor actorAccessor,
        IAntiforgery antiforgery)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsAuthenticated)
        {
            return ApiResponses.Ok(new CurrentUserResponse(
                IsAuthenticated: false,
                UserId: null,
                Username: null,
                DisplayName: null,
                Email: null,
                Roles: [],
                PrimaryCustodianId: null,
                AllowedCustodianIds: [],
                IsOnboarded: false,
                CanEditCatalog: false,
                CanOperateCustody: false,
                IsAdmin: false,
                AccessTokenExpiresAt: null,
                RefreshTokenExpiresAt: null,
                CsrfToken: null));
        }

        var isBearer = httpContext.Request.Headers.Authorization.Any(h =>
            h is not null && h.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase));
        var csrfToken = isBearer ? null : antiforgery.GetAndStoreTokens(httpContext).RequestToken;

        return ApiResponses.Ok(new CurrentUserResponse(
            IsAuthenticated: true,
            UserId: actor.UserId,
            Username: actor.Username,
            DisplayName: actor.DisplayName,
            Email: actor.Email,
            Roles: [.. actor.Roles.Order(StringComparer.Ordinal)],
            PrimaryCustodianId: actor.PrimaryCustodianId,
            AllowedCustodianIds: [.. actor.AllowedCustodianIds.Order()],
            IsOnboarded: actor.IsOnboarded,
            CanEditCatalog: actor.CanEditCatalog,
            CanOperateCustody: actor.CanOperateCustody,
            IsAdmin: actor.IsAdmin,
            AccessTokenExpiresAt: actor.AccessTokenExpiresAt,
            RefreshTokenExpiresAt: actor.RefreshTokenExpiresAt,
            CsrfToken: csrfToken));
    }

    private static IResult LoginOidc(string? returnUrl)
    {
        var safeReturnUrl = SanitizeReturnUrl(returnUrl);
        return Results.Challenge(
            new AuthenticationProperties { RedirectUri = safeReturnUrl },
            [AuthSchemes.Oidc]);
    }

    private static IResult RegisterOidc(string? returnUrl)
    {
        var props = new AuthenticationProperties { RedirectUri = SanitizeReturnUrl(returnUrl) };
        props.Items[AuthTokenProperties.RegisterFlag] = "true";
        return Results.Challenge(props, [AuthSchemes.Oidc]);
    }

    private static async Task<IResult> Logout(
        HttpContext httpContext,
        IOptionsMonitor<AuthOptions> authOptions,
        string? returnUrl)
    {
        var idToken = await httpContext.GetTokenAsync(AuthSchemes.Cookie, AuthTokenProperties.IdToken);
        await httpContext.SignOutAsync(AuthSchemes.Cookie);

        var safeReturnUrl = SanitizeReturnUrl(returnUrl);
        var opts = authOptions.CurrentValue;
        string? logoutUrl = null;

        if (!string.IsNullOrWhiteSpace(opts.RealmAuthority))
        {
            var postLogoutRedirect = $"{httpContext.Request.Scheme}://{httpContext.Request.Host}{safeReturnUrl}";
            var query = new Dictionary<string, string?>
            {
                ["client_id"] = opts.ClientId,
                ["post_logout_redirect_uri"] = postLogoutRedirect,
            };
            if (!string.IsNullOrWhiteSpace(idToken))
            {
                query["id_token_hint"] = idToken;
            }

            logoutUrl = QueryHelpers.AddQueryString(
                $"{opts.RealmAuthority}/protocol/openid-connect/logout",
                query);
        }

        return ApiResponses.Ok(new LogoutResponse(logoutUrl));
    }

    private static string SanitizeReturnUrl(string? returnUrl)
    {
        if (string.IsNullOrWhiteSpace(returnUrl))
        {
            return "/";
        }

        return returnUrl.StartsWith('/') && !returnUrl.StartsWith("//") && !returnUrl.StartsWith("/\\")
            ? returnUrl
            : "/";
    }
}

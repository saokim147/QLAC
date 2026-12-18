using FluentValidation;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.BuildingBlocks.Endpoint;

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

        auth.MapPost("/login", LoginWithCredentials)
            .AllowAnonymous()
            .Produces<ApiResponse<CurrentUserResponse>>();

        auth.MapGet("/register", RegisterOidc)
            .AllowAnonymous();

        auth.MapPost("/register", RegisterWithCredentials)
            .AllowAnonymous()
            .Produces<ApiResponse<CurrentUserResponse>>(StatusCodes.Status201Created);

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
                AccessTokenExpiresAt: null,
                RefreshTokenExpiresAt: null,
                CsrfToken: null));
        }

        return ApiResponses.Ok(BuildAuthenticatedResponse(httpContext, actor, antiforgery));
    }

    private static async Task<IResult> LoginWithCredentials(
        LoginRequest request,
        IValidator<LoginRequest> validator,
        KeycloakIdentityService identityService,
        HttpContext httpContext,
        ICurrentActorAccessor actorAccessor,
        IAntiforgery antiforgery,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
        {
            return ApiResponses.Error(
                StatusCodes.Status400BadRequest,
                "Thông tin đăng nhập chưa hợp lệ.",
                [.. validation.Errors.Select(e => new ApiError(e.PropertyName, e.ErrorCode, e.ErrorMessage))]);
        }

        var result = await identityService.LoginAsync(request, ct);
        if (result is KeycloakAuthResult.Failure failure)
        {
            return ApiResponses.Error(failure.StatusCode, failure.Message, failure.Errors);
        }

        var session = ((KeycloakAuthResult.Success)result).Session;
        var currentUser = await SignInCookieSessionAsync(httpContext, actorAccessor, antiforgery, session);
        return ApiResponses.Ok(currentUser);
    }

    private static async Task<IResult> RegisterWithCredentials(
        RegisterRequest request,
        IValidator<RegisterRequest> validator,
        KeycloakIdentityService identityService,
        HttpContext httpContext,
        ICurrentActorAccessor actorAccessor,
        IAntiforgery antiforgery,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
        {
            return ApiResponses.Error(
                StatusCodes.Status400BadRequest,
                "Thông tin đăng ký chưa hợp lệ.",
                [.. validation.Errors.Select(e => new ApiError(e.PropertyName, e.ErrorCode, e.ErrorMessage))]);
        }

        var result = await identityService.RegisterAsync(request, ct);
        if (result is KeycloakAuthResult.Failure failure)
        {
            return ApiResponses.Error(failure.StatusCode, failure.Message, failure.Errors);
        }

        var session = ((KeycloakAuthResult.Success)result).Session;
        var currentUser = await SignInCookieSessionAsync(httpContext, actorAccessor, antiforgery, session);
        return ApiResponses.Created("/api/v1/auth/me", currentUser, "Đăng ký tài khoản thành công.");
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
        KeycloakIdentityService identityService,
        IOptionsMonitor<AuthOptions> authOptions,
        string? returnUrl,
        CancellationToken ct)
    {
        var cookieAuth = await httpContext.AuthenticateAsync(AuthSchemes.Cookie);
        var isDirectAuth =
            cookieAuth.Properties?.Items.TryGetValue(AuthTokenProperties.DirectAuthFlag, out var directFlag) == true &&
            string.Equals(directFlag, "true", StringComparison.OrdinalIgnoreCase);
        var refreshToken = cookieAuth.Properties?.GetTokenValue(AuthTokenProperties.RefreshToken);
        var idToken = cookieAuth.Properties?.GetTokenValue(AuthTokenProperties.IdToken);

        await identityService.RevokeRefreshTokenAsync(refreshToken, ct);
        await httpContext.SignOutAsync(AuthSchemes.Cookie);

        string? logoutUrl = null;
        var opts = authOptions.CurrentValue;
        if (!isDirectAuth && !string.IsNullOrWhiteSpace(opts.RealmAuthority))
        {
            var safeReturnUrl = SanitizeReturnUrl(returnUrl);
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

    private static async Task<CurrentUserResponse> SignInCookieSessionAsync(
        HttpContext httpContext,
        ICurrentActorAccessor actorAccessor,
        IAntiforgery antiforgery,
        AuthenticatedCookieSession session)
    {
        await httpContext.SignInAsync(AuthSchemes.Cookie, session.Principal, session.Properties);
        httpContext.User = session.Principal;
        actorAccessor.Current = session.Actor;
        return BuildAuthenticatedResponse(httpContext, session.Actor, antiforgery);
    }

    private static CurrentUserResponse BuildAuthenticatedResponse(
        HttpContext httpContext,
        ActorContext actor,
        IAntiforgery antiforgery)
    {
        var isBearer = httpContext.Request.Headers.Authorization.Any(h =>
            h is not null && h.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase));
        var csrfToken = isBearer ? null : antiforgery.GetAndStoreTokens(httpContext).RequestToken;

        return new CurrentUserResponse(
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
            AccessTokenExpiresAt: actor.AccessTokenExpiresAt,
            RefreshTokenExpiresAt: actor.RefreshTokenExpiresAt,
            CsrfToken: csrfToken);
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

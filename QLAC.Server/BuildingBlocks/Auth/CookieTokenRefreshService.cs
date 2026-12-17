using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Options;

namespace QLAC.Server.BuildingBlocks.Auth;

/// <summary>
/// Enforces BFF cookie access-token and refresh-token expiry using <see cref="TimeProvider"/>
/// and performs idempotent token renewal against Keycloak (<c>revokeRefreshToken: false</c>).
/// </summary>
public sealed class CookieTokenRefreshService(
    IHttpClientFactory httpClientFactory,
    IOptionsMonitor<AuthOptions> authOptions,
    TimeProvider timeProvider,
    ILogger<CookieTokenRefreshService> logger)
{
    public const string HttpClientName = "KeycloakTokenClient";

    private static readonly JwtSecurityTokenHandler TokenHandler = new() { MapInboundClaims = false };

    public async Task ValidateOrRefreshAsync(CookieValidatePrincipalContext context)
    {
        if (context.Principal?.Identity is not { IsAuthenticated: true })
        {
            return;
        }

        var now = timeProvider.GetUtcNow();
        var options = authOptions.CurrentValue;

        if (TryGetTimestamp(context.Properties, AuthTokenProperties.RefreshExpiresAt, out var refreshExpiresAt) &&
            now >= refreshExpiresAt)
        {
            logger.LogInformation("Rejecting BFF session because refresh token expired at {RefreshExpiresAt}.", refreshExpiresAt);
            context.RejectPrincipal();
            return;
        }

        if (!TryGetTimestamp(context.Properties, AuthTokenProperties.ExpiresAt, out var accessExpiresAt))
        {
            return;
        }

        var refreshThreshold = accessExpiresAt - TimeSpan.FromSeconds(Math.Max(0, options.RefreshLeadTimeSeconds));
        if (now < refreshThreshold)
        {
            return;
        }

        var refreshToken = context.Properties.GetTokenValue(AuthTokenProperties.RefreshToken);
        if (string.IsNullOrWhiteSpace(refreshToken) || string.IsNullOrWhiteSpace(options.RealmAuthority))
        {
            context.RejectPrincipal();
            return;
        }

        try
        {
            var client = httpClientFactory.CreateClient(HttpClientName);
            var tokenEndpoint = $"{options.RealmAuthority}/protocol/openid-connect/token";
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "refresh_token",
                ["client_id"] = options.ClientId,
                ["client_secret"] = options.ClientSecret,
                ["refresh_token"] = refreshToken,
            });

            using var response = await client.PostAsync(tokenEndpoint, form, context.HttpContext.RequestAborted);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Keycloak refresh_token grant failed with HTTP {StatusCode}.", (int)response.StatusCode);
                context.RejectPrincipal();
                return;
            }

            var payload = await response.Content.ReadFromJsonAsync<KeycloakTokenResponse>(
                cancellationToken: context.HttpContext.RequestAborted);
            if (payload is null || string.IsNullOrWhiteSpace(payload.AccessToken))
            {
                context.RejectPrincipal();
                return;
            }

            context.Properties.UpdateTokenValue(AuthTokenProperties.AccessToken, payload.AccessToken);
            if (!string.IsNullOrWhiteSpace(payload.RefreshToken))
            {
                context.Properties.UpdateTokenValue(AuthTokenProperties.RefreshToken, payload.RefreshToken);
            }

            if (!string.IsNullOrWhiteSpace(payload.IdToken))
            {
                context.Properties.UpdateTokenValue(AuthTokenProperties.IdToken, payload.IdToken);
            }

            if (payload.ExpiresIn > 0)
            {
                var nextAccessExpiresAt = now.AddSeconds(payload.ExpiresIn).ToString("O", CultureInfo.InvariantCulture);
                context.Properties.Items[AuthTokenProperties.ExpiresAt] = nextAccessExpiresAt;
                context.Properties.UpdateTokenValue(AuthTokenProperties.ExpiresAt, nextAccessExpiresAt);
            }

            if (payload.RefreshExpiresIn > 0)
            {
                var nextRefreshExpiresAt = now.AddSeconds(payload.RefreshExpiresIn);
                context.Properties.Items[AuthTokenProperties.RefreshExpiresAt] =
                    nextRefreshExpiresAt.ToString("O", CultureInfo.InvariantCulture);
                context.Properties.ExpiresUtc = nextRefreshExpiresAt;
            }

            RefreshPrincipalClaimsFromAccessToken(context, payload.AccessToken);
            context.ShouldRenew = true;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            logger.LogWarning(ex, "Failed to reach Keycloak token endpoint during cookie refresh.");
            if (now >= accessExpiresAt)
            {
                context.RejectPrincipal();
            }
        }
    }

    public static bool TryGetTimestamp(AuthenticationProperties? properties, string key, out DateTimeOffset timestamp)
    {
        timestamp = default;
        if (properties is null)
        {
            return false;
        }

        var raw = (properties.Items.TryGetValue(key, out var itemValue) ? itemValue : null)
            ?? properties.GetTokenValue(key);

        return !string.IsNullOrWhiteSpace(raw) &&
               DateTimeOffset.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out timestamp);
    }

    private static void RefreshPrincipalClaimsFromAccessToken(CookieValidatePrincipalContext context, string accessToken)
    {
        if (!TokenHandler.CanReadToken(accessToken))
        {
            return;
        }

        var jwt = TokenHandler.ReadJwtToken(accessToken);
        var identity = new ClaimsIdentity(
            jwt.Claims,
            context.Principal?.Identity?.AuthenticationType ?? AuthSchemes.Cookie,
            QlacClaimTypes.Username,
            QlacClaimTypes.Role);
        context.ReplacePrincipal(new ClaimsPrincipal(identity));
    }

    private sealed record KeycloakTokenResponse(
        [property: JsonPropertyName("access_token")] string? AccessToken,
        [property: JsonPropertyName("refresh_token")] string? RefreshToken,
        [property: JsonPropertyName("id_token")] string? IdToken,
        [property: JsonPropertyName("expires_in")] long ExpiresIn,
        [property: JsonPropertyName("refresh_expires_in")] long RefreshExpiresIn);
}

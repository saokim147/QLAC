using System.Net.Http.Headers;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace QLAC.Server.Modules.Identity.KeycloakAdmin;

/// <summary>
/// Obtains and caches a <c>client_credentials</c> access token for the <c>qlac-admin-api</c>
/// service account, renewing it shortly before expiry.
/// </summary>
public sealed class KeycloakAdminTokenProvider(
    IHttpClientFactory httpClientFactory,
    IOptionsMonitor<AuthOptions> authOptions,
    TimeProvider timeProvider)
{
    private static readonly TimeSpan RenewalLeadTime = TimeSpan.FromSeconds(30);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private string? _accessToken;
    private DateTimeOffset _expiresAt;

    public async Task<string> GetAccessTokenAsync(CancellationToken ct)
    {
        if (TryGetCached() is { } cached)
        {
            return cached;
        }

        await _gate.WaitAsync(ct);
        try
        {
            if (TryGetCached() is { } raced)
            {
                return raced;
            }

            var options = authOptions.CurrentValue;
            if (string.IsNullOrWhiteSpace(options.RealmAuthority) ||
                string.IsNullOrWhiteSpace(options.AdminApi.ClientSecret))
            {
                throw new InvalidOperationException(
                    "Keycloak admin API is not configured (Auth:Authority and Auth:AdminApi:ClientSecret are required).");
            }

            var http = httpClientFactory.CreateClient(CookieTokenRefreshService.HttpClientName);
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "client_credentials",
                ["client_id"] = options.AdminApi.ClientId,
                ["client_secret"] = options.AdminApi.ClientSecret,
            });

            var now = timeProvider.GetUtcNow();
            using var response = await http.PostAsync($"{options.RealmAuthority}/protocol/openid-connect/token", form, ct);
            if (!response.IsSuccessStatusCode)
            {
                throw new HttpRequestException(
                    $"Keycloak admin API token request failed with {(int)response.StatusCode}.",
                    null,
                    response.StatusCode);
            }

            var payload = await response.Content.ReadFromJsonAsync<TokenResponse>(ct);
            if (string.IsNullOrWhiteSpace(payload?.AccessToken))
            {
                throw new HttpRequestException("Keycloak admin API token response did not contain an access token.");
            }

            _accessToken = payload.AccessToken;
            _expiresAt = now.AddSeconds(Math.Max(payload.ExpiresIn, 0));
            return _accessToken;
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Drops the cached token, e.g. after Keycloak rejected it.</summary>
    public void Invalidate() => _accessToken = null;

    private string? TryGetCached() =>
        _accessToken is { } token && timeProvider.GetUtcNow() < _expiresAt - RenewalLeadTime ? token : null;

    private sealed record TokenResponse(
        [property: JsonPropertyName("access_token")] string? AccessToken,
        [property: JsonPropertyName("expires_in")] long ExpiresIn);
}

/// <summary>Attaches the service-account bearer token to Keycloak Admin API requests.</summary>
public sealed class KeycloakAdminBearerHandler(KeycloakAdminTokenProvider tokenProvider) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var token = await tokenProvider.GetAccessTokenAsync(ct);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await base.SendAsync(request, ct);
        if (response.StatusCode == System.Net.HttpStatusCode.Unauthorized)
        {
            tokenProvider.Invalidate();
        }

        return response;
    }
}

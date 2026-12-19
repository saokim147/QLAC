using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace QLAC.Server.Modules.Identity;

/// <summary>
/// Reconciles pre-existing development Keycloak data volumes (<c>--import-realm</c> skips
/// existing realms) so the <c>qlac</c> realm always activates the compiled Keycloakify
/// <c>qlac</c> login theme and keeps <c>qlac-bff</c> locked to Authorization Code + PKCE.
/// </summary>
public sealed class KeycloakDevelopmentReconciler(
    IHttpClientFactory httpClientFactory,
    IOptionsMonitor<AuthOptions> authOptions,
    ILogger<KeycloakDevelopmentReconciler> logger)
{
    private const string LoginThemeName = "qlac";

    public async Task EnsureRealmThemeAsync(CancellationToken ct = default)
    {
        var options = authOptions.CurrentValue;
        if (string.IsNullOrWhiteSpace(options.Authority) ||
            string.IsNullOrWhiteSpace(options.AdminUsername) ||
            string.IsNullOrWhiteSpace(options.AdminPassword))
        {
            return;
        }

        try
        {
            var http = httpClientFactory.CreateClient(CookieTokenRefreshService.HttpClientName);
            var baseUrl = options.Authority.TrimEnd('/');

            using var tokenForm = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = "admin-cli",
                ["username"] = options.AdminUsername,
                ["password"] = options.AdminPassword,
            });

            using var adminTokenRes = await http.PostAsync(
                $"{baseUrl}/realms/master/protocol/openid-connect/token",
                tokenForm,
                ct);
            if (!adminTokenRes.IsSuccessStatusCode)
            {
                logger.LogWarning(
                    "Skipping dev Keycloak realm reconciliation: master token request returned HTTP {StatusCode}.",
                    (int)adminTokenRes.StatusCode);
                return;
            }

            var adminPayload = await adminTokenRes.Content.ReadFromJsonAsync<AdminTokenResponse>(cancellationToken: ct);
            if (string.IsNullOrWhiteSpace(adminPayload?.AccessToken))
            {
                return;
            }

            var adminBase = options.RealmAdminAuthority;

            using var getRealmReq = new HttpRequestMessage(HttpMethod.Get, adminBase);
            getRealmReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
            using var getRealmRes = await http.SendAsync(getRealmReq, ct);
            if (getRealmRes.IsSuccessStatusCode &&
                await getRealmRes.Content.ReadFromJsonAsync<JsonObject>(cancellationToken: ct) is { } realmJson &&
                !string.Equals(realmJson["loginTheme"]?.GetValue<string>(), LoginThemeName, StringComparison.Ordinal))
            {
                realmJson["loginTheme"] = LoginThemeName;
                using var putRealmReq = new HttpRequestMessage(HttpMethod.Put, adminBase)
                {
                    Content = JsonContent.Create(realmJson),
                };
                putRealmReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
                using var putRealmRes = await http.SendAsync(putRealmReq, ct);
                putRealmRes.EnsureSuccessStatusCode();
            }

            using var getClientsReq = new HttpRequestMessage(
                HttpMethod.Get,
                $"{adminBase}/clients?clientId={Uri.EscapeDataString(options.ClientId)}");
            getClientsReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
            using var getClientsRes = await http.SendAsync(getClientsReq, ct);
            if (getClientsRes.IsSuccessStatusCode &&
                await getClientsRes.Content.ReadFromJsonAsync<JsonArray>(cancellationToken: ct) is [JsonObject bffClient, ..] &&
                bffClient["id"]?.GetValue<string>() is { Length: > 0 } clientUuid)
            {
                var directEnabled = bffClient["directAccessGrantsEnabled"]?.GetValue<bool>() == true;
                var serviceAccountEnabled = bffClient["serviceAccountsEnabled"]?.GetValue<bool>() == true;
                if (directEnabled || serviceAccountEnabled)
                {
                    bffClient["directAccessGrantsEnabled"] = false;
                    bffClient["serviceAccountsEnabled"] = false;
                    using var putClientReq = new HttpRequestMessage(HttpMethod.Put, $"{adminBase}/clients/{clientUuid}")
                    {
                        Content = JsonContent.Create(bffClient),
                    };
                    putClientReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
                    using var putClientRes = await http.SendAsync(putClientReq, ct);
                    putClientRes.EnsureSuccessStatusCode();
                }
            }
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Development Keycloak realm theme reconciliation skipped due to error.");
        }
    }

    private sealed record AdminTokenResponse(
        [property: JsonPropertyName("access_token")] string? AccessToken);
}

using System.Net;
using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Modules.Identity;

/// <summary>
/// Reconciles pre-existing development Keycloak data volumes (<c>--import-realm</c> skips
/// existing realms) so the <c>qlac</c> realm always activates the compiled Keycloakify
/// <c>qlac</c> login theme, keeps <c>qlac-bff</c> locked to Authorization Code + PKCE, and has the
/// <c>admin</c> realm role plus the <c>qlac-admin-api</c> service-account client used for user management.
/// </summary>
public sealed class KeycloakDevelopmentReconciler(
    IHttpClientFactory httpClientFactory,
    IOptionsMonitor<AuthOptions> authOptions,
    ILogger<KeycloakDevelopmentReconciler> logger)
{
    private const string LoginThemeName = "qlac";

    /// <summary>
    /// Built-in client scope (Keycloak 26.6+) that adds the audience the Admin REST API now
    /// requires; without it every service-account call is rejected with 401.
    /// </summary>
    internal const string AdminApiAudienceScope = "kc-admin-api";

    private static readonly string[] AdminApiManagementRoles =
        ["view-users", "query-users", "view-realm", "manage-users", "manage-realm"];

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

            await EnsureAdminRoleAsync(http, adminBase, adminPayload.AccessToken, ct);
            await EnsureAdminApiClientAsync(http, adminBase, adminPayload.AccessToken, options.AdminApi, ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Development Keycloak realm theme reconciliation skipped due to error.");
        }
    }

    private static async Task EnsureAdminRoleAsync(HttpClient http, string adminBase, string token, CancellationToken ct)
    {
        using var getRes = await SendAsync(http, HttpMethod.Get, $"{adminBase}/roles/{QlacRoles.Admin}", token, null, ct);
        if (getRes.StatusCode != HttpStatusCode.NotFound)
        {
            getRes.EnsureSuccessStatusCode();
            return;
        }

        using var postRes = await SendAsync(http, HttpMethod.Post, $"{adminBase}/roles", token,
            new { name = QlacRoles.Admin, description = DefaultAdminBootstrapper.AdminRoleDescription }, ct);
        postRes.EnsureSuccessStatusCode();
    }

    private static async Task EnsureAdminApiClientAsync(
        HttpClient http,
        string adminBase,
        string token,
        KeycloakAdminApiOptions adminApi,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(adminApi.ClientSecret))
        {
            return;
        }

        var clientUuid = await FindClientUuidAsync(http, adminBase, token, adminApi.ClientId, ct);
        if (clientUuid is null)
        {
            using var createRes = await SendAsync(http, HttpMethod.Post, $"{adminBase}/clients", token, new
            {
                clientId = adminApi.ClientId,
                name = "QLAC Keycloak Admin API (service account)",
                enabled = true,
                protocol = "openid-connect",
                publicClient = false,
                secret = adminApi.ClientSecret,
                standardFlowEnabled = false,
                implicitFlowEnabled = false,
                directAccessGrantsEnabled = false,
                serviceAccountsEnabled = true,
            }, ct);
            createRes.EnsureSuccessStatusCode();
            clientUuid = await FindClientUuidAsync(http, adminBase, token, adminApi.ClientId, ct)
                ?? throw new InvalidOperationException($"Client '{adminApi.ClientId}' was not found after creation.");
        }

        using var saRes = await SendAsync(http, HttpMethod.Get, $"{adminBase}/clients/{clientUuid}/service-account-user", token, null, ct);
        saRes.EnsureSuccessStatusCode();
        var serviceAccountId = (await saRes.Content.ReadFromJsonAsync<JsonObject>(cancellationToken: ct))?["id"]?.GetValue<string>()
            ?? throw new InvalidOperationException($"Client '{adminApi.ClientId}' has no service-account user.");

        var realmManagementUuid = await FindClientUuidAsync(http, adminBase, token, "realm-management", ct)
            ?? throw new InvalidOperationException("The realm-management client was not found.");
        var mappingsUrl = $"{adminBase}/users/{serviceAccountId}/role-mappings/clients/{realmManagementUuid}";

        using var mappedRes = await SendAsync(http, HttpMethod.Get, mappingsUrl, token, null, ct);
        mappedRes.EnsureSuccessStatusCode();
        var mapped = (await mappedRes.Content.ReadFromJsonAsync<JsonArray>(cancellationToken: ct) ?? [])
            .Select(r => r?["name"]?.GetValue<string>())
            .ToHashSet(StringComparer.Ordinal);

        var missing = new JsonArray();
        foreach (var roleName in AdminApiManagementRoles.Where(r => !mapped.Contains(r)))
        {
            using var roleRes = await SendAsync(http, HttpMethod.Get,
                $"{adminBase}/clients/{realmManagementUuid}/roles/{roleName}", token, null, ct);
            roleRes.EnsureSuccessStatusCode();
            missing.Add(await roleRes.Content.ReadFromJsonAsync<JsonObject>(cancellationToken: ct));
        }

        if (missing.Count > 0)
        {
            using var addRes = await SendAsync(http, HttpMethod.Post, mappingsUrl, token, missing, ct);
            addRes.EnsureSuccessStatusCode();
        }

        await EnsureAdminApiAudienceScopeAsync(http, adminBase, token, clientUuid, ct);
    }

    /// <summary>
    /// Makes <see cref="AdminApiAudienceScope"/> a default scope of the admin-API client. Realms on
    /// Keycloak versions without that scope are left alone.
    /// </summary>
    private static async Task EnsureAdminApiAudienceScopeAsync(
        HttpClient http, string adminBase, string token, string clientUuid, CancellationToken ct)
    {
        using var scopesRes = await SendAsync(http, HttpMethod.Get, $"{adminBase}/client-scopes", token, null, ct);
        scopesRes.EnsureSuccessStatusCode();
        var scopeId = (await scopesRes.Content.ReadFromJsonAsync<JsonArray>(cancellationToken: ct) ?? [])
            .FirstOrDefault(s => s?["name"]?.GetValue<string>() == AdminApiAudienceScope)?["id"]?.GetValue<string>();
        if (scopeId is null)
        {
            return;
        }

        var defaultsUrl = $"{adminBase}/clients/{clientUuid}/default-client-scopes";
        using var defaultsRes = await SendAsync(http, HttpMethod.Get, defaultsUrl, token, null, ct);
        defaultsRes.EnsureSuccessStatusCode();
        var assigned = (await defaultsRes.Content.ReadFromJsonAsync<JsonArray>(cancellationToken: ct) ?? [])
            .Any(s => s?["id"]?.GetValue<string>() == scopeId);
        if (!assigned)
        {
            using var addRes = await SendAsync(http, HttpMethod.Put, $"{defaultsUrl}/{scopeId}", token, null, ct);
            addRes.EnsureSuccessStatusCode();
        }
    }

    private static async Task<string?> FindClientUuidAsync(
        HttpClient http, string adminBase, string token, string clientId, CancellationToken ct)
    {
        using var res = await SendAsync(http, HttpMethod.Get,
            $"{adminBase}/clients?clientId={Uri.EscapeDataString(clientId)}", token, null, ct);
        res.EnsureSuccessStatusCode();
        return await res.Content.ReadFromJsonAsync<JsonArray>(cancellationToken: ct) is [JsonObject client, ..]
            ? client["id"]?.GetValue<string>()
            : null;
    }

    private static async Task<HttpResponseMessage> SendAsync(
        HttpClient http, HttpMethod method, string url, string token, object? body, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body, body.GetType());
        }

        return await http.SendAsync(request, ct);
    }

    private sealed record AdminTokenResponse(
        [property: JsonPropertyName("access_token")] string? AccessToken);
}

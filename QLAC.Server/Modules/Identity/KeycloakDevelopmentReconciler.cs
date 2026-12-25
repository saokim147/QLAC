using System.Net;
using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Http;
using QLAC.Server.Modules.Identity.Models;

namespace QLAC.Server.Modules.Identity;

public sealed class KeycloakDevelopmentReconciler(
    IHttpClientFactory httpClientFactory,
    IOptionsMonitor<AuthOptions> authOptions,
    ILogger<KeycloakDevelopmentReconciler> logger)
{
    private const string LoginThemeName = "qlac";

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
            using var http = httpClientFactory.CreateClient(CookieTokenRefreshService.HttpClientName);
            var rest = new RestClient(http);

            if (await RequestAdminTokenAsync(rest, options, ct) is not { } token)
            {
                return;
            }

            http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var adminBase = options.RealmAdminAuthority;

            await EnsureLoginThemeAsync(rest, adminBase, ct);
            await EnsureBffClientGrantsDisabledAsync(rest, adminBase, options.ClientId, ct);
            await EnsureAdminRoleAsync(rest, adminBase, ct);
            await EnsureAdminApiClientAsync(rest, adminBase, options.AdminApi, ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Development Keycloak realm theme reconciliation skipped due to error.");
        }
    }

    private async Task<string?> RequestAdminTokenAsync(RestClient rest, AuthOptions options, CancellationToken ct)
    {
        try
        {
            var payload = await rest.PostFormAsync<AdminTokenResponse>(
                $"{options.Authority.TrimEnd('/')}/realms/master/protocol/openid-connect/token",
                new Dictionary<string, string>
                {
                    ["grant_type"] = "password",
                    ["client_id"] = "admin-cli",
                    ["username"] = options.AdminUsername,
                    ["password"] = options.AdminPassword,
                },
                ct);
            return string.IsNullOrWhiteSpace(payload?.AccessToken) ? null : payload.AccessToken;
        }
        catch (RestClientException ex)
        {
            logger.LogWarning(
                "Skipping dev Keycloak realm reconciliation: master token request returned HTTP {StatusCode}.",
                (int?)ex.StatusCode);
            return null;
        }
    }

    private static async Task EnsureLoginThemeAsync(RestClient rest, string adminBase, CancellationToken ct)
    {
        var realm = await GetOrDefaultAsync<JsonObject>(rest, adminBase, ct);
        if (realm is null || realm["loginTheme"]?.GetValue<string>() == LoginThemeName)
        {
            return;
        }

        realm["loginTheme"] = LoginThemeName;
        await rest.PutAsync<JsonObject, object>(adminBase, realm, ct);
    }

    private static async Task EnsureBffClientGrantsDisabledAsync(
        RestClient rest, string adminBase, string clientId, CancellationToken ct)
    {
        var clients = await GetOrDefaultAsync<List<JsonObject>>(rest, ClientSearchUrl(adminBase, clientId), ct);
        if (clients?.FirstOrDefault() is not { } client || GetId(client) is not { Length: > 0 } clientUuid)
        {
            return;
        }

        if (client["directAccessGrantsEnabled"]?.GetValue<bool>() != true &&
            client["serviceAccountsEnabled"]?.GetValue<bool>() != true)
        {
            return;
        }

        client["directAccessGrantsEnabled"] = false;
        client["serviceAccountsEnabled"] = false;
        await rest.PutAsync<JsonObject, object>($"{adminBase}/clients/{clientUuid}", client, ct);
    }

    private static async Task EnsureAdminRoleAsync(RestClient rest, string adminBase, CancellationToken ct)
    {
        try
        {
            await rest.GetAsync<JsonObject>($"{adminBase}/roles/{QlacRoles.Admin}", ct: ct);
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            await rest.PostAsync<object, object>(
                $"{adminBase}/roles",
                new { name = QlacRoles.Admin, description = DefaultAdminBootstrapper.AdminRoleDescription },
                ct);
        }
    }

    private static async Task EnsureAdminApiClientAsync(
        RestClient rest, string adminBase, KeycloakAdminApiOptions adminApi, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(adminApi.ClientSecret))
        {
            return;
        }

        var clientUuid = await FindClientUuidAsync(rest, adminBase, adminApi.ClientId, ct);
        if (clientUuid is null)
        {
            await rest.PostAsync<object, object>($"{adminBase}/clients", new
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
            clientUuid = await FindClientUuidAsync(rest, adminBase, adminApi.ClientId, ct)
                ?? throw new InvalidOperationException($"Client '{adminApi.ClientId}' was not found after creation.");
        }

        await EnsureAdminApiManagementRolesAsync(rest, adminBase, adminApi.ClientId, clientUuid, ct);
        await EnsureAdminApiAudienceScopeAsync(rest, adminBase, clientUuid, ct);
    }

    private static async Task EnsureAdminApiManagementRolesAsync(
        RestClient rest, string adminBase, string clientId, string clientUuid, CancellationToken ct)
    {
        var serviceAccount = await rest.GetAsync<JsonObject>(
            $"{adminBase}/clients/{clientUuid}/service-account-user", ct: ct);
        var serviceAccountId = GetId(serviceAccount)
            ?? throw new InvalidOperationException($"Client '{clientId}' has no service-account user.");

        var realmManagementUuid = await FindClientUuidAsync(rest, adminBase, "realm-management", ct)
            ?? throw new InvalidOperationException("The realm-management client was not found.");
        var mappingsUrl = $"{adminBase}/users/{serviceAccountId}/role-mappings/clients/{realmManagementUuid}";

        var mapped = (await rest.GetAsync<List<JsonObject>>(mappingsUrl, ct: ct) ?? []).Select(GetName);
        var missing = new List<JsonObject?>();
        foreach (var roleName in AdminApiManagementRoles.Except(mapped))
        {
            missing.Add(await rest.GetAsync<JsonObject>(
                $"{adminBase}/clients/{realmManagementUuid}/roles/{roleName}", ct: ct));
        }

        if (missing.Count > 0)
        {
            await rest.PostAsync<List<JsonObject?>, object>(mappingsUrl, missing, ct);
        }
    }

    private static async Task EnsureAdminApiAudienceScopeAsync(
        RestClient rest, string adminBase, string clientUuid, CancellationToken ct)
    {
        var scopes = await rest.GetAsync<List<JsonObject>>($"{adminBase}/client-scopes", ct: ct) ?? [];
        if (GetId(scopes.FirstOrDefault(s => GetName(s) == AdminApiAudienceScope)) is not { } scopeId)
        {
            return;
        }

        var defaultsUrl = $"{adminBase}/clients/{clientUuid}/default-client-scopes";
        var assigned = await rest.GetAsync<List<JsonObject>>(defaultsUrl, ct: ct) ?? [];
        if (assigned.All(s => GetId(s) != scopeId))
        {
            await rest.PutAsync($"{defaultsUrl}/{scopeId}", ct);
        }
    }

    private static async Task<string?> FindClientUuidAsync(
        RestClient rest, string adminBase, string clientId, CancellationToken ct)
    {
        var clients = await rest.GetAsync<List<JsonObject>>(ClientSearchUrl(adminBase, clientId), ct: ct);
        return GetId(clients?.FirstOrDefault());
    }

    private static async Task<T?> GetOrDefaultAsync<T>(RestClient rest, string url, CancellationToken ct)
        where T : class
    {
        try
        {
            return await rest.GetAsync<T>(url, ct: ct);
        }
        catch (RestClientException)
        {
            return null;
        }
    }

    private static string ClientSearchUrl(string adminBase, string clientId) =>
        $"{adminBase}/clients?clientId={Uri.EscapeDataString(clientId)}";

    private static string? GetId(JsonObject? representation) => representation?["id"]?.GetValue<string>();

    private static string? GetName(JsonObject? representation) => representation?["name"]?.GetValue<string>();
}

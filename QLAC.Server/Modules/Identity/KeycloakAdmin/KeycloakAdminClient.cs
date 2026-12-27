using System.Globalization;
using System.Net;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Http;
using QLAC.Server.Modules.Identity.Models;

namespace QLAC.Server.Modules.Identity.KeycloakAdmin;

public sealed class KeycloakAdminClient(HttpClient httpClient, IOptionsMonitor<AuthOptions> authOptions)
{
    private readonly RestClient _rest = new(httpClient);

    private string AdminBase
    {
        get
        {
            var adminBase = authOptions.CurrentValue.RealmAdminAuthority;
            return string.IsNullOrWhiteSpace(adminBase)
                ? throw new InvalidOperationException("Auth:Authority is not configured.")
                : adminBase;
        }
    }

    public async Task<IReadOnlyList<KeycloakUser>> SearchUsersAsync(
        string? search, bool? enabled, int first, int max, CancellationToken ct)
    {
        var query = SearchQuery(search, enabled);
        query["briefRepresentation"] = "false";
        query["first"] = first.ToString(CultureInfo.InvariantCulture);
        query["max"] = max.ToString(CultureInfo.InvariantCulture);
        return await _rest.GetAsync<List<KeycloakUser>>($"{AdminBase}/users", query, ct) ?? [];
    }

    public async Task<int> CountUsersAsync(string? search, bool? enabled, CancellationToken ct) =>
        await _rest.GetAsync<int>($"{AdminBase}/users/count", SearchQuery(search, enabled), ct);

    public async Task<KeycloakUser?> GetUserAsync(string id, CancellationToken ct)
    {
        try
        {
            return await _rest.GetAsync<KeycloakUser>($"{AdminBase}/users/{Uri.EscapeDataString(id)}", ct: ct);
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public async Task<KeycloakUser?> FindUserByUsernameAsync(string username, CancellationToken ct)
    {
        var users = await _rest.GetAsync<List<KeycloakUser>>(
            $"{AdminBase}/users",
            new Dictionary<string, string?> { ["username"] = username, ["exact"] = "true", ["briefRepresentation"] = "false" },
            ct);
        return users?.FirstOrDefault(u => string.Equals(u.Username, username, StringComparison.OrdinalIgnoreCase));
    }

    public async Task<IReadOnlyList<KeycloakRole>> GetUserRealmRolesAsync(string userId, CancellationToken ct) =>
        await _rest.GetAsync<List<KeycloakRole>>(
            $"{AdminBase}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", ct: ct) ?? [];

    public async Task<IReadOnlyList<KeycloakUser>> GetRoleMembersAsync(
        string roleName, int first, int max, CancellationToken ct)
    {
        try
        {
            return await _rest.GetAsync<List<KeycloakUser>>(
                $"{AdminBase}/roles/{Uri.EscapeDataString(roleName)}/users",
                new Dictionary<string, string?>
                {
                    ["briefRepresentation"] = "false",
                    ["first"] = first.ToString(CultureInfo.InvariantCulture),
                    ["max"] = max.ToString(CultureInfo.InvariantCulture),
                },
                ct) ?? [];
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return [];
        }
    }

    public async Task<KeycloakRole?> GetRealmRoleAsync(string roleName, CancellationToken ct)
    {
        try
        {
            return await _rest.GetAsync<KeycloakRole>($"{AdminBase}/roles/{Uri.EscapeDataString(roleName)}", ct: ct);
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public async Task<KeycloakRole> EnsureRealmRoleAsync(string roleName, string description, CancellationToken ct)
    {
        if (await GetRealmRoleAsync(roleName, ct) is { } existing)
        {
            return existing;
        }

        try
        {
            await _rest.PostAsync<KeycloakRole, object>(
                $"{AdminBase}/roles", new KeycloakRole(null, roleName, description), ct);
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.Conflict)
        {
        }

        return await GetRealmRoleAsync(roleName, ct)
            ?? throw new InvalidOperationException($"Realm role '{roleName}' could not be created.");
    }

    public Task CreateRealmRoleAsync(string roleName, string description, CancellationToken ct) =>
        _rest.PostAsync<KeycloakRole, object>($"{AdminBase}/roles", new KeycloakRole(null, roleName, description), ct);

    public async Task DeleteRealmRoleAsync(string roleName, CancellationToken ct)
    {
        try
        {
            await _rest.DeleteAsync($"{AdminBase}/roles/{Uri.EscapeDataString(roleName)}", ct);
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
        }
    }

    public Task CreateUserAsync(KeycloakNewUser user, CancellationToken ct) =>
        _rest.PostAsync<KeycloakNewUser, object>($"{AdminBase}/users", user, ct);

    public Task ResetPasswordAsync(string userId, string password, bool temporary, CancellationToken ct) =>
        _rest.PutAsync<KeycloakCredential, object>(
            $"{AdminBase}/users/{Uri.EscapeDataString(userId)}/reset-password",
            new KeycloakCredential("password", password, temporary),
            ct);

    public Task AddRealmRolesAsync(string userId, IReadOnlyList<KeycloakRole> roles, CancellationToken ct) =>
        _rest.PostAsync<IReadOnlyList<KeycloakRole>, object>(
            $"{AdminBase}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", roles, ct);

    public Task RemoveRealmRolesAsync(string userId, IReadOnlyList<KeycloakRole> roles, CancellationToken ct) =>
        _rest.DeleteAsync(
            $"{AdminBase}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", roles, ct);

    public async Task<bool> SetUserCustodianAsync(string userId, long? custodianId, CancellationToken ct)
    {
        var url = $"{AdminBase}/users/{Uri.EscapeDataString(userId)}";
        JsonObject user;
        try
        {
            user = await _rest.GetAsync<JsonObject>(url, ct: ct)
                ?? throw new InvalidOperationException("Keycloak returned an empty user.");
        }
        catch (RestClientException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return false;
        }

        if (user["attributes"] is not JsonObject attributes)
        {
            attributes = [];
            user["attributes"] = attributes;
        }

        attributes.Remove(QlacClaimTypes.AllowedCustodianIds);
        attributes.Remove(QlacClaimTypes.CustodianId);
        if (custodianId is { } id)
        {
            attributes[QlacClaimTypes.CustodianId] = new JsonArray(id.ToString(CultureInfo.InvariantCulture));
        }

        await _rest.PutAsync<JsonObject, object>(url, user, ct);
        return true;
    }

    public async Task<bool> EnsureUnmanagedAttributesVisibleToAdminsAsync(CancellationToken ct)
    {
        var url = $"{AdminBase}/users/profile";
        var profile = await _rest.GetAsync<JsonObject>(url, ct: ct)
            ?? throw new InvalidOperationException("Keycloak returned an empty user profile configuration.");
        if (profile["unmanagedAttributePolicy"]?.GetValue<string>() == "ADMIN_EDIT")
        {
            return false;
        }

        profile["unmanagedAttributePolicy"] = "ADMIN_EDIT";
        await _rest.PutAsync<JsonObject, object>(url, profile, ct);
        return true;
    }

    private static Dictionary<string, string?> SearchQuery(string? search, bool? enabled)
    {
        var query = new Dictionary<string, string?>();
        if (!string.IsNullOrWhiteSpace(search))
        {
            query["search"] = $"*{search.Trim().Trim('*')}*";
        }

        if (enabled is { } isEnabled)
        {
            query["enabled"] = isEnabled ? "true" : "false";
        }

        return query;
    }
}

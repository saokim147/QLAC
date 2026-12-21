using System.Globalization;
using System.Net;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Http;

namespace QLAC.Server.Modules.Identity.KeycloakAdmin;

public sealed record KeycloakUser(
    string Id,
    string Username,
    string? FirstName,
    string? LastName,
    string? Email,
    bool Enabled,
    bool EmailVerified,
    long? CreatedTimestamp,
    Dictionary<string, List<string>>? Attributes,
    List<string>? RequiredActions);

public sealed record KeycloakRole(string? Id, string Name, string? Description);

public sealed record KeycloakCredential(string Type, string Value, bool Temporary);

public sealed record KeycloakNewUser(
    string Username,
    string? Email,
    string? FirstName,
    string? LastName,
    bool Enabled,
    bool EmailVerified,
    IReadOnlyList<KeycloakCredential>? Credentials);

/// <summary>
/// Thin client over the Keycloak Admin REST API for the configured realm, authenticated as the
/// <c>qlac-admin-api</c> service account (see <see cref="KeycloakAdminBearerHandler"/>).
/// Non-success responses surface as <see cref="RestClientException"/>.
/// </summary>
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

    /// <summary>Direct members of a realm role; an unknown role yields an empty list.</summary>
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
            // Created concurrently by another instance.
        }

        return await GetRealmRoleAsync(roleName, ct)
            ?? throw new InvalidOperationException($"Realm role '{roleName}' could not be created.");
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
        _rest.DeleteAsync<IReadOnlyList<KeycloakRole>>(
            $"{AdminBase}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", roles, ct);

    /// <summary>
    /// Makes attributes outside the declarative user profile (<c>custodian_id</c>,
    /// <c>allowed_custodian_ids</c>) visible to the Admin API. Keycloak 26 hides them by default.
    /// A realm that already sets a policy is left as it is. Returns whether the profile changed.
    /// </summary>
    public async Task<bool> EnsureUnmanagedAttributesVisibleToAdminsAsync(CancellationToken ct)
    {
        var url = $"{AdminBase}/users/profile";
        var profile = await _rest.GetAsync<JsonObject>(url, ct: ct)
            ?? throw new InvalidOperationException("Keycloak returned an empty user profile configuration.");
        if (profile["unmanagedAttributePolicy"] is not null)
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
            // Keycloak's search is prefix-based by default; wildcards make it a "contains" match.
            query["search"] = $"*{search.Trim().Trim('*')}*";
        }

        if (enabled is { } isEnabled)
        {
            query["enabled"] = isEnabled ? "true" : "false";
        }

        return query;
    }
}

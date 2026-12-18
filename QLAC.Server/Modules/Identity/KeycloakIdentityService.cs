using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.Modules.Identity.Endpoints;

namespace QLAC.Server.Modules.Identity;

public sealed record AuthenticatedCookieSession(
    ClaimsPrincipal Principal,
    AuthenticationProperties Properties,
    ActorContext Actor);

public abstract record KeycloakAuthResult
{
    public sealed record Success(AuthenticatedCookieSession Session) : KeycloakAuthResult;

    public sealed record Failure(
        int StatusCode,
        string Message,
        IReadOnlyList<ApiError>? Errors = null) : KeycloakAuthResult;
}

/// <summary>
/// Handles BFF credential exchange (direct grant), self-registration via the BFF client's
/// Keycloak service account, and back-channel refresh-token revocation so browser login and
/// registration stay entirely inside the React SPA without redirecting to Keycloak's UI.
/// </summary>
public sealed class KeycloakIdentityService(
    IHttpClientFactory httpClientFactory,
    IOptionsMonitor<AuthOptions> authOptions,
    TimeProvider timeProvider,
    ILogger<KeycloakIdentityService> logger)
{
    private static readonly JwtSecurityTokenHandler TokenHandler = new() { MapInboundClaims = false };

    private static readonly string[] SupplementalIdTokenClaims =
    [
        QlacClaimTypes.Username,
        QlacClaimTypes.DisplayName,
        QlacClaimTypes.Email,
        "given_name",
        "family_name"
    ];

    public async Task<KeycloakAuthResult> LoginAsync(LoginRequest request, CancellationToken ct)
    {
        var options = authOptions.CurrentValue;
        if (string.IsNullOrWhiteSpace(options.RealmAuthority))
        {
            return new KeycloakAuthResult.Failure(
                StatusCodes.Status503ServiceUnavailable,
                "Máy chủ xác thực chưa được cấu hình.");
        }

        try
        {
            var client = httpClientFactory.CreateClient(CookieTokenRefreshService.HttpClientName);
            var tokenEndpoint = $"{options.RealmAuthority}/protocol/openid-connect/token";
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = options.ClientId,
                ["client_secret"] = options.ClientSecret,
                ["username"] = request.Username.Trim(),
                ["password"] = request.Password,
                ["scope"] = "openid profile email",
            });

            using var response = await client.PostAsync(tokenEndpoint, form, ct);
            if (!response.IsSuccessStatusCode)
            {
                var oauthError = await TryReadJsonAsync<KeycloakOAuthError>(response.Content, ct);
                return MapTokenError(response.StatusCode, oauthError);
            }

            var payload = await response.Content.ReadFromJsonAsync<KeycloakTokenResponse>(cancellationToken: ct);
            if (payload is null || string.IsNullOrWhiteSpace(payload.AccessToken))
            {
                return new KeycloakAuthResult.Failure(
                    StatusCodes.Status502BadGateway,
                    "Phản hồi xác thực từ máy chủ định danh không hợp lệ.");
            }

            var session = BuildCookieSession(payload, timeProvider.GetUtcNow());
            return new KeycloakAuthResult.Success(session);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Failed to reach Keycloak token endpoint during BFF login.");
            return new KeycloakAuthResult.Failure(
                StatusCodes.Status503ServiceUnavailable,
                "Không thể kết nối tới máy chủ xác thực.");
        }
    }

    public async Task<KeycloakAuthResult> RegisterAsync(RegisterRequest request, CancellationToken ct)
    {
        var options = authOptions.CurrentValue;
        if (string.IsNullOrWhiteSpace(options.RealmAuthority) || string.IsNullOrWhiteSpace(options.RealmAdminAuthority))
        {
            return new KeycloakAuthResult.Failure(
                StatusCodes.Status503ServiceUnavailable,
                "Máy chủ xác thực chưa được cấu hình.");
        }

        try
        {
            var client = httpClientFactory.CreateClient(CookieTokenRefreshService.HttpClientName);
            var serviceToken = await AcquireServiceAccountTokenAsync(client, options, ct);
            if (string.IsNullOrWhiteSpace(serviceToken))
            {
                return new KeycloakAuthResult.Failure(
                    StatusCodes.Status502BadGateway,
                    "Không thể khởi tạo phiên quản trị đăng ký tài khoản.");
            }

            var username = request.Username.Trim();
            var email = request.Email.Trim();
            var createPayload = new KeycloakCreateUserPayload(
                Username: username,
                Email: email,
                FirstName: request.FirstName.Trim(),
                LastName: request.LastName.Trim(),
                Enabled: true,
                EmailVerified: false,
                Credentials:
                [
                    new KeycloakCredentialPayload(
                        Type: "password",
                        Value: request.Password,
                        Temporary: false)
                ]);

            using var createRequest = new HttpRequestMessage(HttpMethod.Post, $"{options.RealmAdminAuthority}/users")
            {
                Content = JsonContent.Create(createPayload),
            };
            createRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", serviceToken);

            using var createResponse = await client.SendAsync(createRequest, ct);
            if (!createResponse.IsSuccessStatusCode)
            {
                var adminError = await TryReadJsonAsync<KeycloakAdminError>(createResponse.Content, ct);
                return MapRegistrationError(createResponse.StatusCode, adminError);
            }

            return await LoginAsync(new LoginRequest(username, request.Password), ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Failed to reach Keycloak Admin API during BFF self-registration.");
            return new KeycloakAuthResult.Failure(
                StatusCodes.Status503ServiceUnavailable,
                "Không thể kết nối tới máy chủ xác thực.");
        }
    }

    public async Task RevokeRefreshTokenAsync(string? refreshToken, CancellationToken ct)
    {
        var options = authOptions.CurrentValue;
        if (string.IsNullOrWhiteSpace(refreshToken) || string.IsNullOrWhiteSpace(options.RealmAuthority))
        {
            return;
        }

        try
        {
            var client = httpClientFactory.CreateClient(CookieTokenRefreshService.HttpClientName);
            var logoutEndpoint = $"{options.RealmAuthority}/protocol/openid-connect/logout";
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["client_id"] = options.ClientId,
                ["client_secret"] = options.ClientSecret,
                ["refresh_token"] = refreshToken,
            });

            using var response = await client.PostAsync(logoutEndpoint, form, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning(
                    "Keycloak back-channel logout returned HTTP {StatusCode}.",
                    (int)response.StatusCode);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Failed to reach Keycloak logout endpoint during BFF logout.");
        }
    }

    /// <summary>
    /// Reconciles pre-existing development Keycloak data volumes (<c>--import-realm</c> skips
    /// existing realms) so <c>qlac-bff</c> always has direct-grant and user-registration service
    /// account roles enabled without requiring developers to wipe local Docker volumes.
    /// </summary>
    public async Task EnsureDevelopmentClientCapabilitiesAsync(CancellationToken ct = default)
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
                    "Skipping dev Keycloak client reconciliation: master token request returned HTTP {StatusCode}.",
                    (int)adminTokenRes.StatusCode);
                return;
            }

            var adminPayload = await adminTokenRes.Content.ReadFromJsonAsync<KeycloakTokenResponse>(cancellationToken: ct);
            if (string.IsNullOrWhiteSpace(adminPayload?.AccessToken))
            {
                return;
            }

            var adminBase = options.RealmAdminAuthority;
            using var getClientsReq = new HttpRequestMessage(
                HttpMethod.Get,
                $"{adminBase}/clients?clientId={Uri.EscapeDataString(options.ClientId)}");
            getClientsReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);

            using var getClientsRes = await http.SendAsync(getClientsReq, ct);
            if (!getClientsRes.IsSuccessStatusCode)
            {
                return;
            }

            var clients = await getClientsRes.Content.ReadFromJsonAsync<JsonArray>(cancellationToken: ct);
            if (clients is not [JsonObject bffClient, ..])
            {
                return;
            }

            var clientUuid = bffClient["id"]?.GetValue<string>();
            if (string.IsNullOrWhiteSpace(clientUuid))
            {
                return;
            }

            var directEnabled = bffClient["directAccessGrantsEnabled"]?.GetValue<bool>() == true;
            var serviceAccountEnabled = bffClient["serviceAccountsEnabled"]?.GetValue<bool>() == true;
            if (!directEnabled || !serviceAccountEnabled)
            {
                bffClient["directAccessGrantsEnabled"] = true;
                bffClient["serviceAccountsEnabled"] = true;

                using var updateReq = new HttpRequestMessage(HttpMethod.Put, $"{adminBase}/clients/{clientUuid}")
                {
                    Content = JsonContent.Create(bffClient),
                };
                updateReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
                using var updateRes = await http.SendAsync(updateReq, ct);
                updateRes.EnsureSuccessStatusCode();
            }

            using var saUserReq = new HttpRequestMessage(
                HttpMethod.Get,
                $"{adminBase}/clients/{clientUuid}/service-account-user");
            saUserReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
            using var saUserRes = await http.SendAsync(saUserReq, ct);
            if (!saUserRes.IsSuccessStatusCode)
            {
                return;
            }

            var saUser = await saUserRes.Content.ReadFromJsonAsync<JsonElement>(cancellationToken: ct);
            var saUserId = saUser.GetProperty("id").GetString();

            using var rmClientReq = new HttpRequestMessage(
                HttpMethod.Get,
                $"{adminBase}/clients?clientId=realm-management");
            rmClientReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
            using var rmClientRes = await http.SendAsync(rmClientReq, ct);
            if (!rmClientRes.IsSuccessStatusCode)
            {
                return;
            }

            var rmClients = await rmClientRes.Content.ReadFromJsonAsync<JsonElement[]>(cancellationToken: ct);
            if (rmClients is not [{ } rmClient, ..] || string.IsNullOrWhiteSpace(saUserId))
            {
                return;
            }

            var rmClientUuid = rmClient.GetProperty("id").GetString()!;
            var rolesToAssign = new List<JsonElement>(capacity: 2);
            foreach (var roleName in new[] { "manage-users", "view-users" })
            {
                using var roleReq = new HttpRequestMessage(
                    HttpMethod.Get,
                    $"{adminBase}/clients/{rmClientUuid}/roles/{roleName}");
                roleReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
                using var roleRes = await http.SendAsync(roleReq, ct);
                if (roleRes.IsSuccessStatusCode)
                {
                    rolesToAssign.Add(await roleRes.Content.ReadFromJsonAsync<JsonElement>(cancellationToken: ct));
                }
            }

            if (rolesToAssign.Count > 0)
            {
                using var assignReq = new HttpRequestMessage(
                    HttpMethod.Post,
                    $"{adminBase}/users/{saUserId}/role-mappings/clients/{rmClientUuid}")
                {
                    Content = JsonContent.Create(rolesToAssign),
                };
                assignReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", adminPayload.AccessToken);
                using var assignRes = await http.SendAsync(assignReq, ct);
                assignRes.EnsureSuccessStatusCode();
            }
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Development Keycloak client capability reconciliation did not complete.");
        }
    }

    private async Task<string?> AcquireServiceAccountTokenAsync(
        HttpClient client,
        AuthOptions options,
        CancellationToken ct)
    {
        var tokenEndpoint = $"{options.RealmAuthority}/protocol/openid-connect/token";
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = options.ClientId,
            ["client_secret"] = options.ClientSecret,
        });

        using var response = await client.PostAsync(tokenEndpoint, form, ct);
        if (!response.IsSuccessStatusCode)
        {
            var err = await TryReadJsonAsync<KeycloakOAuthError>(response.Content, ct);
            logger.LogWarning(
                "Keycloak client_credentials grant for {ClientId} failed with HTTP {StatusCode} ({Error}: {Description}).",
                options.ClientId,
                (int)response.StatusCode,
                err?.Error,
                err?.ErrorDescription);
            return null;
        }

        var payload = await response.Content.ReadFromJsonAsync<KeycloakTokenResponse>(cancellationToken: ct);
        return payload?.AccessToken;
    }

    private static AuthenticatedCookieSession BuildCookieSession(KeycloakTokenResponse payload, DateTimeOffset now)
    {
        var claims = new List<Claim>();
        var presentTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        if (!string.IsNullOrWhiteSpace(payload.AccessToken) && TokenHandler.CanReadToken(payload.AccessToken))
        {
            var accessJwt = TokenHandler.ReadJwtToken(payload.AccessToken);
            foreach (var claim in accessJwt.Claims)
            {
                claims.Add(claim);
                presentTypes.Add(claim.Type);
            }
        }

        if (!string.IsNullOrWhiteSpace(payload.IdToken) && TokenHandler.CanReadToken(payload.IdToken))
        {
            var idJwt = TokenHandler.ReadJwtToken(payload.IdToken);
            foreach (var claimType in SupplementalIdTokenClaims)
            {
                if (!presentTypes.Contains(claimType) &&
                    idJwt.Claims.FirstOrDefault(c => string.Equals(c.Type, claimType, StringComparison.OrdinalIgnoreCase)) is { } extra)
                {
                    claims.Add(extra);
                    presentTypes.Add(claimType);
                }
            }
        }

        var identity = new ClaimsIdentity(
            claims,
            AuthSchemes.Cookie,
            QlacClaimTypes.Username,
            QlacClaimTypes.Role);
        var principal = new ClaimsPrincipal(identity);

        DateTimeOffset? accessExpiresAt = payload.ExpiresIn > 0
            ? now.AddSeconds(payload.ExpiresIn)
            : null;
        DateTimeOffset? refreshExpiresAt = payload.RefreshExpiresIn > 0
            ? now.AddSeconds(payload.RefreshExpiresIn)
            : null;

        var properties = new AuthenticationProperties();
        properties.Items[AuthTokenProperties.DirectAuthFlag] = "true";

        var tokens = new List<AuthenticationToken>
        {
            new() { Name = AuthTokenProperties.AccessToken, Value = payload.AccessToken! }
        };

        if (!string.IsNullOrWhiteSpace(payload.RefreshToken))
        {
            tokens.Add(new AuthenticationToken
            {
                Name = AuthTokenProperties.RefreshToken,
                Value = payload.RefreshToken
            });
        }

        if (!string.IsNullOrWhiteSpace(payload.IdToken))
        {
            tokens.Add(new AuthenticationToken
            {
                Name = AuthTokenProperties.IdToken,
                Value = payload.IdToken
            });
        }

        if (accessExpiresAt.HasValue)
        {
            var accessIso = accessExpiresAt.Value.ToString("O", CultureInfo.InvariantCulture);
            properties.Items[AuthTokenProperties.ExpiresAt] = accessIso;
            tokens.Add(new AuthenticationToken
            {
                Name = AuthTokenProperties.ExpiresAt,
                Value = accessIso
            });
        }

        if (refreshExpiresAt.HasValue)
        {
            properties.Items[AuthTokenProperties.RefreshExpiresAt] =
                refreshExpiresAt.Value.ToString("O", CultureInfo.InvariantCulture);
            properties.ExpiresUtc = refreshExpiresAt.Value;
            properties.IsPersistent = true;
        }

        properties.StoreTokens(tokens);

        var actor = ActorContextFactory.FromPrincipal(principal, accessExpiresAt, refreshExpiresAt);
        return new AuthenticatedCookieSession(principal, properties, actor);
    }

    private KeycloakAuthResult.Failure MapTokenError(HttpStatusCode statusCode, KeycloakOAuthError? error)
    {
        if (string.Equals(error?.Error, "invalid_grant", StringComparison.OrdinalIgnoreCase))
        {
            var desc = error?.ErrorDescription ?? string.Empty;
            if (desc.Contains("disabled", StringComparison.OrdinalIgnoreCase))
            {
                return new KeycloakAuthResult.Failure(
                    StatusCodes.Status403Forbidden,
                    "Tài khoản đã bị vô hiệu hóa.");
            }

            if (desc.Contains("not fully set up", StringComparison.OrdinalIgnoreCase))
            {
                return new KeycloakAuthResult.Failure(
                    StatusCodes.Status403Forbidden,
                    "Tài khoản chưa hoàn tất thiết lập trên hệ thống xác thực.");
            }

            return new KeycloakAuthResult.Failure(
                StatusCodes.Status401Unauthorized,
                "Tên đăng nhập hoặc mật khẩu không chính xác.");
        }

        logger.LogWarning(
            "Keycloak password grant failed with HTTP {StatusCode} ({Error}: {Description}).",
            (int)statusCode,
            error?.Error,
            error?.ErrorDescription);

        return new KeycloakAuthResult.Failure(
            StatusCodes.Status502BadGateway,
            "Không thể xác thực với máy chủ định danh.");
    }

    private KeycloakAuthResult.Failure MapRegistrationError(HttpStatusCode statusCode, KeycloakAdminError? error)
    {
        var rawMessage = error?.ErrorMessage ?? error?.Error ?? string.Empty;

        if (statusCode == HttpStatusCode.Conflict)
        {
            if (rawMessage.Contains("email", StringComparison.OrdinalIgnoreCase))
            {
                const string emailMsg = "Email này đã được sử dụng.";
                return new KeycloakAuthResult.Failure(
                    StatusCodes.Status409Conflict,
                    emailMsg,
                    [new ApiError("Email", "DUPLICATE_EMAIL", emailMsg)]);
            }

            if (rawMessage.Contains("username", StringComparison.OrdinalIgnoreCase))
            {
                const string userMsg = "Tên đăng nhập này đã tồn tại.";
                return new KeycloakAuthResult.Failure(
                    StatusCodes.Status409Conflict,
                    userMsg,
                    [new ApiError("Username", "DUPLICATE_USERNAME", userMsg)]);
            }

            return new KeycloakAuthResult.Failure(
                StatusCodes.Status409Conflict,
                "Tên đăng nhập hoặc email đã tồn tại.");
        }

        if (statusCode == HttpStatusCode.BadRequest)
        {
            if (rawMessage.Contains("password", StringComparison.OrdinalIgnoreCase))
            {
                const string pwdMsg = "Mật khẩu chưa đáp ứng chính sách bảo mật của hệ thống.";
                return new KeycloakAuthResult.Failure(
                    StatusCodes.Status400BadRequest,
                    pwdMsg,
                    [new ApiError("Password", "INVALID_PASSWORD", pwdMsg)]);
            }

            return new KeycloakAuthResult.Failure(
                StatusCodes.Status400BadRequest,
                "Thông tin đăng ký không hợp lệ.");
        }

        logger.LogWarning(
            "Keycloak user registration failed with HTTP {StatusCode}: {Message}.",
            (int)statusCode,
            rawMessage);

        return new KeycloakAuthResult.Failure(
            StatusCodes.Status502BadGateway,
            "Không thể tạo tài khoản trên máy chủ định danh.");
    }

    private static async Task<T?> TryReadJsonAsync<T>(HttpContent content, CancellationToken ct)
    {
        try
        {
            return await content.ReadFromJsonAsync<T>(cancellationToken: ct);
        }
        catch (JsonException)
        {
            return default;
        }
    }

    private sealed record KeycloakTokenResponse(
        [property: JsonPropertyName("access_token")] string? AccessToken,
        [property: JsonPropertyName("refresh_token")] string? RefreshToken,
        [property: JsonPropertyName("id_token")] string? IdToken,
        [property: JsonPropertyName("expires_in")] long ExpiresIn,
        [property: JsonPropertyName("refresh_expires_in")] long RefreshExpiresIn);

    private sealed record KeycloakOAuthError(
        [property: JsonPropertyName("error")] string? Error,
        [property: JsonPropertyName("error_description")] string? ErrorDescription);

    private sealed record KeycloakAdminError(
        [property: JsonPropertyName("errorMessage")] string? ErrorMessage,
        [property: JsonPropertyName("error")] string? Error);

    private sealed record KeycloakCreateUserPayload(
        [property: JsonPropertyName("username")] string Username,
        [property: JsonPropertyName("email")] string Email,
        [property: JsonPropertyName("firstName")] string FirstName,
        [property: JsonPropertyName("lastName")] string LastName,
        [property: JsonPropertyName("enabled")] bool Enabled,
        [property: JsonPropertyName("emailVerified")] bool EmailVerified,
        [property: JsonPropertyName("credentials")] IReadOnlyList<KeycloakCredentialPayload> Credentials);

    private sealed record KeycloakCredentialPayload(
        [property: JsonPropertyName("type")] string Type,
        [property: JsonPropertyName("value")] string Value,
        [property: JsonPropertyName("temporary")] bool Temporary);
}

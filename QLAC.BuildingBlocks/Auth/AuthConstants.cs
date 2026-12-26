using System.Globalization;
using Microsoft.AspNetCore.Authentication;

namespace QLAC.BuildingBlocks.Auth;

public static class AuthSchemes
{
    public const string Smart = "QlacSmartAuth";
    public const string Cookie = "QlacCookie";
    public const string Oidc = "KeycloakOidc";
    public const string Bearer = "Bearer";
}

public static class AuthPolicies
{
    public const string OnboardedUser = "OnboardedUser";
    public const string CatalogWrite = Permissions.CatalogWrite;
    public const string CustodyWrite = Permissions.CustodyWrite;
    public const string UserAdmin = "UserAdmin";
}

public static class AuthTokenProperties
{
    public const string AccessToken = "access_token";
    public const string RefreshToken = "refresh_token";
    public const string IdToken = "id_token";
    public const string ExpiresAt = "expires_at";
    public const string RefreshExpiresAt = "refresh_expires_at";
    public const string RegisterFlag = "kc_register";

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
}

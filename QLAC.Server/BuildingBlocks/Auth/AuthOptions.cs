namespace QLAC.Server.BuildingBlocks.Auth;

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
    public const string CatalogWrite = "CatalogWrite";
    public const string CustodyWrite = "CustodyWrite";
}

public static class AuthTokenProperties
{
    public const string AccessToken = "access_token";
    public const string RefreshToken = "refresh_token";
    public const string IdToken = "id_token";
    public const string ExpiresAt = "expires_at";
    public const string RefreshExpiresAt = "refresh_expires_at";
    public const string RegisterFlag = "kc_register";
}

public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    public string Authority { get; set; } = string.Empty;
    public string Realm { get; set; } = "qlac";
    public string ClientId { get; set; } = "qlac-bff";
    public string ClientSecret { get; set; } = string.Empty;
    public bool RequireHttpsMetadata { get; set; } = true;
    public int RefreshLeadTimeSeconds { get; set; } = 60;
    public int ClockSkewSeconds { get; set; } = 30;
    public string CookieName { get; set; } = ".QLAC.Session";

    public string RealmAuthority =>
        string.IsNullOrWhiteSpace(Authority)
            ? string.Empty
            : $"{Authority.TrimEnd('/')}/realms/{Realm.Trim('/')}";
}

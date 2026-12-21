namespace QLAC.Server.Modules.Identity;

public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    public string Authority { get; set; } = string.Empty;
    public string Realm { get; set; } = "qlac";
    public string ClientId { get; set; } = "qlac-bff";
    public string ClientSecret { get; set; } = string.Empty;
    public string AdminUsername { get; set; } = string.Empty;
    public string AdminPassword { get; set; } = string.Empty;
    public bool RequireHttpsMetadata { get; set; } = true;
    public int RefreshLeadTimeSeconds { get; set; } = 60;
    public int ClockSkewSeconds { get; set; } = 30;
    public string CookieName { get; set; } = ".QLAC.Session";

    /// <summary>Service-account client the server uses to call the Keycloak Admin REST API.</summary>
    public KeycloakAdminApiOptions AdminApi { get; set; } = new();

    /// <summary>Account the startup bootstrapper ensures exists with the <c>admin</c> realm role.</summary>
    public DefaultAdminOptions DefaultAdmin { get; set; } = new();

    public string RealmAuthority =>
        string.IsNullOrWhiteSpace(Authority)
            ? string.Empty
            : $"{Authority.TrimEnd('/')}/realms/{Realm.Trim('/')}";

    public string RealmAdminAuthority =>
        string.IsNullOrWhiteSpace(Authority)
            ? string.Empty
            : $"{Authority.TrimEnd('/')}/admin/realms/{Realm.Trim('/')}";
}

public sealed class KeycloakAdminApiOptions
{
    public string ClientId { get; set; } = "qlac-admin-api";
    public string ClientSecret { get; set; } = string.Empty;
}

public sealed class DefaultAdminOptions
{
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string? Email { get; set; }
}

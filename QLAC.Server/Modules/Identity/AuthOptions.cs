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

    public string RealmAuthority =>
        string.IsNullOrWhiteSpace(Authority)
            ? string.Empty
            : $"{Authority.TrimEnd('/')}/realms/{Realm.Trim('/')}";

    public string RealmAdminAuthority =>
        string.IsNullOrWhiteSpace(Authority)
            ? string.Empty
            : $"{Authority.TrimEnd('/')}/admin/realms/{Realm.Trim('/')}";
}

using Microsoft.Extensions.Options;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Identity.KeycloakAdmin;
using QLAC.Server.Modules.Identity.Models;

namespace QLAC.Server.Modules.Identity;

/// <summary>
/// Idempotently ensures the <c>admin</c> realm role and the configured default admin account exist
/// in Keycloak, and that custodian attributes are visible to the Admin API. A newly created admin
/// gets a temporary password that must be changed at first login; an existing admin's password is
/// never touched. Failures are logged so a Keycloak outage cannot block startup.
/// </summary>
public sealed class DefaultAdminBootstrapper(
    KeycloakAdminClient keycloak,
    IOptionsMonitor<AuthOptions> authOptions,
    ILogger<DefaultAdminBootstrapper> logger)
{
    public const string AdminRoleDescription =
        "Quản trị hệ thống: quản lý người dùng; toàn quyền nghiệp vụ trên mọi đơn vị.";

    public async Task EnsureDefaultAdminAsync(CancellationToken ct = default)
    {
        var options = authOptions.CurrentValue;
        var admin = options.DefaultAdmin;
        if (string.IsNullOrWhiteSpace(options.Authority) ||
            string.IsNullOrWhiteSpace(options.AdminApi.ClientSecret))
        {
            logger.LogWarning("Skipping default admin bootstrap: the Keycloak admin API is not configured.");
            return;
        }

        if (string.IsNullOrWhiteSpace(admin.Username) || string.IsNullOrWhiteSpace(admin.Password))
        {
            logger.LogWarning("Skipping default admin bootstrap: Auth:DefaultAdmin:Username/Password are not set.");
            return;
        }

        try
        {
            if (await keycloak.EnsureUnmanagedAttributesVisibleToAdminsAsync(ct))
            {
                logger.LogInformation("Set the realm's unmanaged attribute policy to ADMIN_EDIT.");
            }

            var adminRole = await keycloak.EnsureRealmRoleAsync(QlacRoles.Admin, AdminRoleDescription, ct);

            var user = await keycloak.FindUserByUsernameAsync(admin.Username, ct);
            if (user is null)
            {
                await keycloak.CreateUserAsync(
                    new KeycloakNewUser(
                        Username: admin.Username,
                        Email: string.IsNullOrWhiteSpace(admin.Email) ? null : admin.Email,
                        FirstName: "Quản trị",
                        LastName: "Hệ thống",
                        Enabled: true,
                        EmailVerified: true,
                        Credentials: [new KeycloakCredential("password", admin.Password, Temporary: true)]),
                    ct);
                user = await keycloak.FindUserByUsernameAsync(admin.Username, ct)
                    ?? throw new InvalidOperationException($"Default admin '{admin.Username}' was not found after creation.");
                logger.LogInformation("Created default admin user {Username}.", admin.Username);
            }

            var roles = await keycloak.GetUserRealmRolesAsync(user.Id, ct);
            if (!roles.Any(r => string.Equals(r.Name, QlacRoles.Admin, StringComparison.OrdinalIgnoreCase)))
            {
                await keycloak.AddRealmRolesAsync(user.Id, [adminRole], ct);
                logger.LogInformation("Granted realm role {Role} to {Username}.", QlacRoles.Admin, admin.Username);
            }
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Default admin bootstrap skipped due to error.");
        }
    }
}

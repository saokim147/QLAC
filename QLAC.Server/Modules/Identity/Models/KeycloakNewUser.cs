namespace QLAC.Server.Modules.Identity.Models;

public sealed record KeycloakNewUser(
    string Username,
    string? Email,
    string? FirstName,
    string? LastName,
    bool Enabled,
    bool EmailVerified,
    IReadOnlyList<KeycloakCredential>? Credentials);

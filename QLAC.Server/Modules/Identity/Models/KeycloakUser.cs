namespace QLAC.Server.Modules.Identity.Models;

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

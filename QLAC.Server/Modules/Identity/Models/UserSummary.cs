namespace QLAC.Server.Modules.Identity.Models;

public sealed record UserSummary(
    string Id,
    string Username,
    string? FirstName,
    string? LastName,
    string? Email,
    bool Enabled,
    IReadOnlyList<string> Roles,
    long? PrimaryCustodianId,
    bool IsOnboarded);

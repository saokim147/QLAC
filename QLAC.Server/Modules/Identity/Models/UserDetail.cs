namespace QLAC.Server.Modules.Identity.Models;

public sealed record UserDetail(
    string Id,
    string Username,
    string? FirstName,
    string? LastName,
    string? Email,
    bool Enabled,
    bool EmailVerified,
    DateTimeOffset? CreatedAt,
    IReadOnlyList<string> Roles,
    long? PrimaryCustodianId,
    IReadOnlyList<long> AllowedCustodianIds,
    bool IsOnboarded,
    IReadOnlyList<string> RequiredActions);

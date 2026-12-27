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
    IReadOnlyList<long> ViewableCustodianIds,
    IReadOnlyDictionary<string, IReadOnlyList<long>> Permissions,
    bool IsOnboarded,
    IReadOnlyList<string> RequiredActions);

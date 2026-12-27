namespace QLAC.Server.Modules.Identity.Models;

public sealed record CurrentUserResponse(
    bool IsAuthenticated,
    string? UserId,
    string? Username,
    string? DisplayName,
    string? Email,
    IReadOnlyList<string> Roles,
    long? PrimaryCustodianId,
    IReadOnlyList<long> AllowedCustodianIds,
    IReadOnlyList<long> ViewableCustodianIds,
    bool IsOnboarded,
    IReadOnlyDictionary<string, IReadOnlyList<long>> Permissions,
    bool IsAdmin,
    DateTimeOffset? AccessTokenExpiresAt,
    DateTimeOffset? RefreshTokenExpiresAt,
    string? CsrfToken);

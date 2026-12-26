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
    bool ViewsAllCustodians,
    bool IsOnboarded,
    bool CanEditCatalog,
    bool CanOperateCustody,
    bool IsAdmin,
    DateTimeOffset? AccessTokenExpiresAt,
    DateTimeOffset? RefreshTokenExpiresAt,
    string? CsrfToken);

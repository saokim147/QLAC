namespace QLAC.Server.Modules.Identity.Models;

public sealed record AssignUserRolesRequest(IReadOnlyList<string>? Roles);

namespace QLAC.Server.Modules.Identity.Models;

/// <summary>Request body of <c>PUT /admin/users/{id}/roles</c>.</summary>
public sealed record AssignUserRolesRequest(IReadOnlyList<string>? Roles);

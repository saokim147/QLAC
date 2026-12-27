namespace QLAC.Server.Modules.Identity.Data;

public sealed class AccessRole
{
    public long Id { get; set; }
    public required string Name { get; set; }
    public required string Label { get; set; }
    public int Version { get; set; } = 1;
    public List<AccessRolePermission> Permissions { get; set; } = [];

    public string[] PermissionNames() => [.. Permissions.Select(p => p.Permission).Order(StringComparer.Ordinal)];
}

public sealed class AccessRolePermission
{
    public long RoleId { get; set; }
    public required string Permission { get; set; }
}

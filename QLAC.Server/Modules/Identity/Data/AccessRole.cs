using QLAC.BuildingBlocks.Auth;

namespace QLAC.Server.Modules.Identity.Data;

public sealed class AccessRole
{
    public long Id { get; set; }
    public required string Name { get; set; }
    public required string Label { get; set; }
    public int Version { get; set; } = 1;
    public List<AccessRolePermission> Permissions { get; set; } = [];

    public PermissionGrant[] Grants() =>
        [.. Permissions.OrderBy(p => p.Permission, StringComparer.Ordinal).Select(p => new PermissionGrant(p.Permission, p.Reach))];

    public string[] DescribeGrants() =>
        [.. Grants().Select(g => $"{g.Permission}:{g.Reach.ToString().ToUpperInvariant()}")];
}

public sealed class AccessRolePermission
{
    public long RoleId { get; set; }
    public required string Permission { get; set; }
    public Reach Reach { get; set; }
}

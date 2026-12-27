namespace QLAC.Server.Modules.Identity.Data;

public static class AccessChangeKind
{
    public const string RoleCreated = "ROLE_CREATED";
    public const string RoleUpdated = "ROLE_UPDATED";
    public const string RoleDeleted = "ROLE_DELETED";
    public const string UserRolesSet = "USER_ROLES_SET";
}

public sealed class AccessChange
{
    public long Id { get; set; }
    public required string Kind { get; set; }
    public required string Subject { get; set; }
    public required string ChangedBy { get; set; }
    public DateTimeOffset ChangedAt { get; set; } = DateTimeOffset.UtcNow;
    public string? LabelBefore { get; set; }
    public string? LabelAfter { get; set; }
    public string[] EntriesBefore { get; set; } = [];
    public string[] EntriesAfter { get; set; } = [];
}

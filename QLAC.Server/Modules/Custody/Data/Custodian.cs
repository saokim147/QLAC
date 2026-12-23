namespace QLAC.Server.Modules.Custody.Data;

/// <summary>A node of the custody hierarchy; <see cref="ParentId"/> is its direct superior.</summary>
public sealed class Custodian
{
    public long Id { get; set; }
    public long? ParentId { get; set; }
}

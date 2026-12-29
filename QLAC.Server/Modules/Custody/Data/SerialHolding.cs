namespace QLAC.Server.Modules.Custody.Data;

public sealed class SerialHolding
{
    public long Id { get; set; }
    public long TemplateId { get; set; }
    public long CustodianId { get; set; }
    public long SeqFrom { get; set; }
    public long SeqTo { get; set; }
    public required string SerialFrom { get; set; }
    public required string SerialTo { get; set; }
    public required string Status { get; set; }
    public long? LockedByAllocationId { get; set; }
    public long? LockedByRecallId { get; set; }
    public long? TemporaryDeclarationId { get; set; }
    public long? RetailAgentId { get; set; }
    public long? LossReportId { get; set; }
}

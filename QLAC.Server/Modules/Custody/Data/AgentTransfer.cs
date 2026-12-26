namespace QLAC.Server.Modules.Custody.Data;

public static class AgentTransferDirection
{
    public const string ToAgent = "TO_AGENT";
    public const string FromAgent = "FROM_AGENT";

    public static IReadOnlyList<string> All { get; } = [ToAgent, FromAgent];
}

public sealed class AgentTransfer
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public required string Direction { get; set; }
    public long CustodianId { get; set; }
    public long RetailAgentId { get; set; }
    public RetailAgent? RetailAgent { get; set; }
    public DateOnly TransferredOn { get; set; }
    public string? Note { get; set; }
    public required string RecordedBy { get; set; }
    public DateTimeOffset RecordedAt { get; set; }

    public List<AgentTransferLine> Lines { get; set; } = [];
}

public sealed class AgentTransferLine
{
    public long Id { get; set; }
    public long AgentTransferId { get; set; }
    public long TemplateId { get; set; }
    public int Quantity { get; set; }
    public long? SeqFrom { get; set; }
    public long? SeqTo { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
}

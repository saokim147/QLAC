namespace QLAC.Server.Modules.Custody.Data;

public static class LossReportKind
{
    public const string Lost = "LOST";
    public const string Damaged = "DAMAGED";

    public static IReadOnlyList<string> All { get; } = [Lost, Damaged];
}

public static class LossReportStatus
{
    public const string Pending = "PENDING";
    public const string Approved = "APPROVED";
    public const string Rejected = "REJECTED";
}

public sealed class LossReport
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public required string Kind { get; set; }
    public long CustodianId { get; set; }
    public long ApproverCustodianId { get; set; }
    public long? RetailAgentId { get; set; }
    public RetailAgent? RetailAgent { get; set; }
    public DateOnly DiscoveredOn { get; set; }
    public required string Reason { get; set; }
    public required string Status { get; set; }
    public required string ReportedBy { get; set; }
    public DateTimeOffset ReportedAt { get; set; }
    public string? DecidedBy { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public string? RejectionReason { get; set; }

    public List<LossReportLine> Lines { get; set; } = [];
}

public sealed class LossReportLine
{
    public long Id { get; set; }
    public long LossReportId { get; set; }
    public long TemplateId { get; set; }
    public int Quantity { get; set; }
    public long? SeqFrom { get; set; }
    public long? SeqTo { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
}

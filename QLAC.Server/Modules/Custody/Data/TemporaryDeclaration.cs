namespace QLAC.Server.Modules.Custody.Data;

public static class TemporaryDeclarationStatus
{
    public const string Recorded = "RECORDED";
    public const string Cancelled = "CANCELLED";
}

public static class IssuanceSource
{
    public const string Phone = "PHONE";
    public const string Fax = "FAX";
    public const string QuickReport = "QUICK_REPORT";

    public static IReadOnlyList<string> Temporary { get; } = [Phone, Fax, QuickReport];
}

public sealed class TemporaryDeclaration
{
    public long Id { get; set; }
    public long HolderCustodianId { get; set; }
    public long DeclaringCustodianId { get; set; }
    public long? RetailAgentId { get; set; }
    public RetailAgent? RetailAgent { get; set; }
    public DateTimeOffset IssuedAt { get; set; }
    public required string Source { get; set; }
    public required string Status { get; set; }
    public required string RecordedBy { get; set; }
    public DateTimeOffset RecordedAt { get; set; }

    public string? CancelledBy { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public string? CancelReason { get; set; }

    public List<TemporaryDeclarationLine> Lines { get; set; } = [];
}

public sealed class TemporaryDeclarationLine
{
    public long Id { get; set; }
    public long TemporaryDeclarationId { get; set; }
    public long TemplateId { get; set; }
    public int Quantity { get; set; }
    public long? SeqFrom { get; set; }
    public long? SeqTo { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
}

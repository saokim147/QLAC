namespace QLAC.Server.Modules.Custody.Data;

public static class AllocationRequestStatus
{
    public const string Requested = "REQUESTED";
    public const string Allocated = "ALLOCATED";
    public const string Rejected = "REJECTED";
    public const string Withdrawn = "WITHDRAWN";
}

public sealed class AllocationRequest
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public long RequestingCustodianId { get; set; }
    public long SuperiorCustodianId { get; set; }
    public string? ReceivingAgentCode { get; set; }
    public DateOnly RequestedOn { get; set; }
    public string? Note { get; set; }
    public required string Status { get; set; }
    public required string RequestedBy { get; set; }
    public DateTimeOffset RequestedAt { get; set; }

    public string? ClosedBy { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public string? CloseReason { get; set; }

    public List<AllocationRequestLine> Lines { get; set; } = [];

    public Allocation? Allocation { get; set; }
}

public sealed class AllocationRequestLine
{
    public long Id { get; set; }
    public long AllocationRequestId { get; set; }
    public long TemplateId { get; set; }

    public int Quantity { get; set; }
}

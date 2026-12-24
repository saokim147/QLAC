namespace QLAC.Server.Modules.Custody.Data;

public static class AllocationRequestStatus
{
    public const string Requested = "REQUESTED";
    public const string Allocated = "ALLOCATED";
    public const string Rejected = "REJECTED";
    public const string Withdrawn = "WITHDRAWN";
}

/// <summary>A subordinate asking its direct superior for stock (AC01.01). It reserves nothing.</summary>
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

    /// <summary>Who allocated against, rejected or withdrew the request; <see cref="Status"/> tells which.</summary>
    public string? ClosedBy { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public string? CloseReason { get; set; }

    public List<AllocationRequestLine> Lines { get; set; } = [];

    /// <summary>What the superior gave for this request, once it did.</summary>
    public Allocation? Allocation { get; set; }
}

public sealed class AllocationRequestLine
{
    public long Id { get; set; }
    public long AllocationRequestId { get; set; }
    public long TemplateId { get; set; }

    /// <summary>Serials for serialized templates, management units otherwise.</summary>
    public int Quantity { get; set; }
}

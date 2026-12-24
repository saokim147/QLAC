namespace QLAC.Server.Modules.Custody.Data;

public sealed class Allocation
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public long FromCustodianId { get; set; }
    public long ToCustodianId { get; set; }
    /// <summary>The request this allocation answers; empty when the superior allocated without one.</summary>
    public long? AllocationRequestId { get; set; }
    public string? ReceivingAgentCode { get; set; }
    public DateOnly AllocatedOn { get; set; }
    public required string Status { get; set; }
    public required string RecordedBy { get; set; }
    public string? ConfirmedBy { get; set; }
    public DateTimeOffset? ConfirmedAt { get; set; }
    public List<AllocationLine> Lines { get; set; } = [];

    /// <summary>Every correction made before confirmation, oldest first.</summary>
    public List<AllocationAdjustment> Adjustments { get; set; } = [];
}

public sealed class AllocationLine
{
    public long Id { get; set; }
    public long AllocationId { get; set; }
    public long TemplateId { get; set; }
    public int Quantity { get; set; }
    public long PackagingUnitId { get; set; }
    public int? SerialCount { get; set; }
    public long? SeqFrom { get; set; }
    public long? SeqTo { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
}

/// <summary>A correction of an allocation, keeping what the allocation said before it.</summary>
public sealed class AllocationAdjustment
{
    public long Id { get; set; }
    public long AllocationId { get; set; }
    public required string Reason { get; set; }
    public required string AdjustedBy { get; set; }
    public DateTimeOffset AdjustedAt { get; set; }
    public long PreviousToCustodianId { get; set; }
    public string? PreviousReceivingAgentCode { get; set; }
    public List<AllocationAdjustmentLine> PreviousLines { get; set; } = [];
}

public sealed class AllocationAdjustmentLine
{
    public long Id { get; set; }
    public long AllocationAdjustmentId { get; set; }
    public long TemplateId { get; set; }
    public int Quantity { get; set; }
    public long PackagingUnitId { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
}

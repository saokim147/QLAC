namespace QLAC.Server.Modules.Custody.Data;

public static class RecallStatus
{
    public const string Requested = "REQUESTED";
    public const string Returned = "RETURNED";
    public const string Confirmed = "CONFIRMED";
    public const string Cancelled = "CANCELLED";
    public const string Rejected = "REJECTED";
}

/// <summary>A superior taking unissued stock back from its direct subordinate (AC03).</summary>
public sealed class Recall
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public long SuperiorCustodianId { get; set; }
    public long SubordinateCustodianId { get; set; }
    public DateOnly RequestedOn { get; set; }
    public DateOnly? DueOn { get; set; }
    public required string Reason { get; set; }
    public required string Status { get; set; }
    public required string RequestedBy { get; set; }
    public DateTimeOffset RequestedAt { get; set; }

    /// <summary>Who confirmed, cancelled or rejected the recall; <see cref="Status"/> tells which.</summary>
    public string? ClosedBy { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public string? CloseReason { get; set; }

    public List<RecallLine> Lines { get; set; } = [];

    /// <summary>Every return attempt, oldest first; earlier ones were sent back.</summary>
    public List<RecallReturn> Returns { get; set; } = [];
}

public sealed class RecallLine
{
    public long Id { get; set; }
    public long RecallId { get; set; }
    public long TemplateId { get; set; }

    /// <summary>Serials for serialized templates, management units otherwise.</summary>
    public int Quantity { get; set; }
}

public sealed class RecallReturn
{
    public long Id { get; set; }
    public long RecallId { get; set; }
    public DateOnly ReturnedOn { get; set; }
    public string? ScheduleRef { get; set; }
    public string? ShortfallReason { get; set; }
    public required string ReturnedBy { get; set; }
    public DateTimeOffset ReturnedAt { get; set; }
    public string? SentBackBy { get; set; }
    public DateTimeOffset? SentBackAt { get; set; }
    public string? SentBackReason { get; set; }
    public List<RecallReturnLine> Lines { get; set; } = [];
}

public sealed class RecallReturnLine
{
    public long Id { get; set; }
    public long RecallReturnId { get; set; }
    public long TemplateId { get; set; }
    public int Quantity { get; set; }
    public long? SeqFrom { get; set; }
    public long? SeqTo { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
}

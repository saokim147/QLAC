using System.Text.Json.Serialization;

namespace QLAC.Server.Modules.Custody.Data;

public sealed class RetailAgent
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public required string Name { get; set; }
    public long ManagingCustodianId { get; set; }
    public required string RecordedBy { get; set; }
    public DateTimeOffset RecordedAt { get; set; }

    [JsonIgnore]
    public List<AgencyContract> Contracts { get; set; } = [];
}

public sealed class AgencyContract
{
    public long Id { get; set; }
    public long RetailAgentId { get; set; }
    public required string ContractNumber { get; set; }
    public DateOnly StartsOn { get; set; }
    public DateOnly? EndsOn { get; set; }
    public required string RecordedBy { get; set; }
    public DateTimeOffset RecordedAt { get; set; }

    public DateOnly? TerminatedOn { get; set; }
    public string? TerminatedBy { get; set; }
    public string? TerminationReason { get; set; }
}

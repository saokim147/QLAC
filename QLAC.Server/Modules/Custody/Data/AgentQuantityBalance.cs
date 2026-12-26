namespace QLAC.Server.Modules.Custody.Data;

public sealed class AgentQuantityBalance
{
    public long TemplateId { get; set; }
    public long CustodianId { get; set; }
    public long RetailAgentId { get; set; }
    public int HeldQuantity { get; set; }
}

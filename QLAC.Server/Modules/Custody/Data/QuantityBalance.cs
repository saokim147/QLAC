namespace QLAC.Server.Modules.Custody.Data;

public sealed class QuantityBalance
{
    public long TemplateId { get; set; }
    public long CustodianId { get; set; }
    public long ManagementUnitId { get; set; }
    public int AvailableQuantity { get; set; }
    public int InTransitQuantity { get; set; }
    public int IssuedQuantity { get; set; }
    public int LostQuantity { get; set; }
    public int DamagedQuantity { get; set; }
}

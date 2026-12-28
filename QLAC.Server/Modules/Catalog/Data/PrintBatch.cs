namespace QLAC.Server.Modules.Catalog.Data;

public sealed class PrintBatch
{
    public long Id { get; set; }
    public long? TemplateId { get; set; }
    public long PrinterId { get; set; }
    public DateOnly PrintedOn { get; set; }
    public int Quantity { get; set; }
    public long QuantityUnitId { get; set; }
    public decimal UnitCost { get; set; }
    public required string Currency { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
    public required string Status { get; set; }
    public PrintBatchReceiving? Receiving { get; set; }
}

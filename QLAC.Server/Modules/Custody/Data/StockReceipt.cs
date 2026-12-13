namespace QLAC.Server.Modules.Custody.Data;

public sealed class StockReceipt
{
    public long Id { get; set; }
    public required string Code { get; set; }
    public long ReceivingCustodianId { get; set; }
    public DateOnly ReceivedOn { get; set; }
    public required string RecordedBy { get; set; }
    public string? AttachmentRef { get; set; }
    public List<StockReceiptLine> Lines { get; set; } = [];
}

public sealed class StockReceiptLine
{
    public long Id { get; set; }
    public long StockReceiptId { get; set; }
    public long? PrintBatchId { get; set; }
    public long TemplateId { get; set; }
    public int Quantity { get; set; }
    public long PackagingUnitId { get; set; }
    public int? SerialCount { get; set; }
    public long? SeqFrom { get; set; }
    public long? SeqTo { get; set; }
    public string? SerialFrom { get; set; }
    public string? SerialTo { get; set; }
    public decimal UnitPrice { get; set; }
}

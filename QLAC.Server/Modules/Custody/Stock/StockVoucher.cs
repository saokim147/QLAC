using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Stock;

/// <summary>The one voucher that stock in transit belongs to, and the custodian giving that stock away.</summary>
internal sealed record StockVoucher
{
    private StockVoucher(Allocation? allocation, Recall? recall, long giverId) =>
        (Allocation, Recall, GiverId) = (allocation, recall, giverId);

    public Allocation? Allocation { get; }
    public Recall? Recall { get; }
    public long GiverId { get; }

    public static StockVoucher Of(Allocation allocation) => new(allocation, null, allocation.FromCustodianId);

    public static StockVoucher Of(Recall recall) => new(null, recall, recall.SubordinateCustodianId);
}

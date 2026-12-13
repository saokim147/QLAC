using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Repository;

public sealed record CustodianStock(
    long CustodianId,
    SerialHolding[] SerialHoldings,
    QuantityBalance[] QuantityBalances);

public sealed record AllocationFilter(
    long? FromCustodianId = null,
    long? ToCustodianId = null,
    string? Status = null);

public interface ICustodyRepository
{
    Task<long> RecordStockReceiptAsync(StockReceipt receipt, CancellationToken ct = default);
    Task<StockReceipt[]> ListStockReceiptsAsync(CancellationToken ct = default);
    Task<StockReceipt?> GetStockReceiptAsync(long id, CancellationToken ct = default);

    Task<long> CreateAllocationAsync(Allocation allocation, CancellationToken ct = default);
    Task<bool> ConfirmAllocationReceiptAsync(
        long allocationId,
        long confirmedByCustodianId,
        string confirmedBy,
        CancellationToken ct = default);
    Task<Allocation[]> ListAllocationsAsync(AllocationFilter? filter = null, CancellationToken ct = default);
    Task<Allocation?> GetAllocationAsync(long id, CancellationToken ct = default);

    Task<CustodianStock> GetCustodianStockAsync(long custodianId, CancellationToken ct = default);
}

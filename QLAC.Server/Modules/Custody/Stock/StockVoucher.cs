using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Stock;

internal sealed record StockVoucher
{
    private StockVoucher(long giverId) => GiverId = giverId;

    public Allocation? Allocation { get; private init; }
    public Recall? Recall { get; private init; }
    public TemporaryDeclaration? Declaration { get; private init; }
    public long GiverId { get; }
    public StockPlace Source => new(GiverId, Declaration?.RetailAgentId);

    public static StockVoucher Of(Allocation allocation) => new(allocation.FromCustodianId) { Allocation = allocation };

    public static StockVoucher Of(Recall recall) => new(recall.SubordinateCustodianId) { Recall = recall };

    public static StockVoucher Of(TemporaryDeclaration declaration) =>
        new(declaration.HolderCustodianId) { Declaration = declaration };
}

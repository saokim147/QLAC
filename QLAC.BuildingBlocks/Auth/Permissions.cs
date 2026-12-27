namespace QLAC.BuildingBlocks.Auth;

public static class Permissions
{
    public const string CatalogWrite = "catalog.write";
    public const string StockReceive = "stock.receive";
    public const string StockRequest = "stock.request";
    public const string StockAllocate = "stock.allocate";
    public const string StockConfirm = "stock.confirm";
    public const string StockRecall = "stock.recall";
    public const string SalesDeclare = "sales.declare";
    public const string AgentsManage = "agents.manage";
    public const string AgentStockTransfer = "agent_stock.transfer";

    public static IReadOnlyList<string> All { get; } =
    [
        CatalogWrite,
        StockReceive,
        StockRequest,
        StockAllocate,
        StockConfirm,
        StockRecall,
        SalesDeclare,
        AgentsManage,
        AgentStockTransfer,
    ];
}

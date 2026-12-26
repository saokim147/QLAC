namespace QLAC.Server.Modules.Custody.Stock;

internal sealed record StockPlace(long CustodianId, long? RetailAgentId = null);

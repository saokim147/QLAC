namespace QLAC.Server.Modules.Catalog;

internal sealed class CatalogConflictException(string message) : Exception(message)
{
    public const string PrintBatchStockReceived =
        "This print batch cannot be edited or deleted because its stock has already been received.";
}

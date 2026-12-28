namespace QLAC.Server.Modules.Catalog.Data;

public sealed record PrintBatchReceiving(
    string Status,
    long Received,
    long Total,
    IReadOnlyList<SerialSpan> RemainingSerials);

public sealed record SerialSpan(string SerialFrom, string SerialTo, long Count);

public static class PrintBatchReceivingStatus
{
    public const string NotReceived = "NOT_RECEIVED";
    public const string PartiallyReceived = "PARTIALLY_RECEIVED";
    public const string Received = "FULLY_RECEIVED";

    public static string Of(long received, long total) =>
        received <= 0 ? NotReceived : received < total ? PartiallyReceived : Received;
}

namespace QLAC.Server.Modules.Custody.Stock;

/// <summary>
/// One line of stock to move, already checked against the catalog. <paramref name="Number"/> is its
/// 1-based position in the voucher, used in messages.
/// </summary>
internal abstract record StockLine(int Number, long TemplateId)
{
    /// <summary>Reads the columns every voucher line stores: a line with sequences is a serial line.</summary>
    public static StockLine From(
        int number,
        long templateId,
        int quantity,
        long? seqFrom,
        long? seqTo,
        string? serialFrom,
        string? serialTo) =>
        seqFrom is { } from && seqTo is { } to
            ? new SerialLine(number, templateId, from, to, serialFrom!, serialTo!)
            : new QuantityLine(number, templateId, quantity);
}

internal sealed record SerialLine(
    int Number,
    long TemplateId,
    long SeqFrom,
    long SeqTo,
    string SerialFrom,
    string SerialTo) : StockLine(Number, TemplateId);

/// <summary>Quantity is in the template's management unit.</summary>
internal sealed record QuantityLine(int Number, long TemplateId, int Quantity) : StockLine(Number, TemplateId);

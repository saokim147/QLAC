namespace QLAC.Server.Modules.Custody.Stock;

internal abstract record StockLine(int Number, long TemplateId)
{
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

internal sealed record QuantityLine(int Number, long TemplateId, int Quantity) : StockLine(Number, TemplateId);

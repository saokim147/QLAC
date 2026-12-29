using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Stock;

internal static class VoucherLines
{
    public static StockLine[] ToStockLines(this StockReceipt receipt) =>
        [.. receipt.Lines.Select((l, i) => StockLine.From(
            i + 1, l.TemplateId, l.Quantity, l.SeqFrom, l.SeqTo, l.SerialFrom, l.SerialTo))];

    public static StockLine[] ToStockLines(this Allocation allocation) =>
        [.. allocation.Lines.Select((l, i) => StockLine.From(
            i + 1, l.TemplateId, l.Quantity, l.SeqFrom, l.SeqTo, l.SerialFrom, l.SerialTo))];

    public static StockLine[] ToStockLines(this RecallReturn attempt) =>
        [.. attempt.Lines.Select((l, i) => StockLine.From(
            i + 1, l.TemplateId, l.Quantity, l.SeqFrom, l.SeqTo, l.SerialFrom, l.SerialTo))];

    public static StockLine[] ToStockLines(this TemporaryDeclaration declaration) =>
        [.. declaration.Lines.Select((l, i) => StockLine.From(
            i + 1, l.TemplateId, l.Quantity, l.SeqFrom, l.SeqTo, l.SerialFrom, l.SerialTo))];

    public static StockLine[] ToStockLines(this LossReport report) =>
        [.. report.Lines.Select((l, i) => StockLine.From(
            i + 1, l.TemplateId, l.Quantity, l.SeqFrom, l.SeqTo, l.SerialFrom, l.SerialTo))];

    public static StockLine[] ToStockLines(this AgentTransfer transfer) =>
        [.. transfer.Lines.Select((l, i) => StockLine.From(
            i + 1, l.TemplateId, l.Quantity, l.SeqFrom, l.SeqTo, l.SerialFrom, l.SerialTo))];
}

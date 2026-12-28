using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Queries;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Queries;

internal static class PrintBatchReceivingReader
{
    public static async Task FillAsync(
        IReadOnlyCollection<PrintBatch> batches,
        CatalogDbContext db,
        IMessageBus bus,
        CancellationToken ct)
    {
        if (batches.Count == 0)
        {
            return;
        }

        var templateIds = batches.Select(b => b.TemplateId).OfType<long>().Distinct().ToArray();
        var schemas = await db.CertificateTemplateDetails.AsNoTracking()
            .Where(d => templateIds.Contains(d.TemplateId) && d.TrackingMode == "SERIALIZED")
            .Join(db.SerialSchemas, d => d.SerialSchemaId, s => s.Id, (d, s) => new { d.TemplateId, Schema = s })
            .ToDictionaryAsync(x => x.TemplateId, x => x.Schema, ct);
        var received = await bus.InvokeAsync<ReceivedStock>(
            new GetReceivedStock([.. batches.Select(b => b.Id)], [.. schemas.Keys]), ct);
        var quantities = received.Quantities.ToDictionary(q => q.PrintBatchId, q => q.Quantity);
        var ranges = received.SerialRanges.ToLookup(r => r.TemplateId);

        foreach (var batch in batches)
        {
            batch.Receiving = batch.TemplateId is { } templateId && schemas.TryGetValue(templateId, out var schema)
                ? BySerials(batch, schema, ranges[templateId])
                : ByQuantity(batch, quantities.GetValueOrDefault(batch.Id));
        }
    }

    private static PrintBatchReceiving ByQuantity(PrintBatch batch, long received) =>
        new(PrintBatchReceivingStatus.Of(received, batch.Quantity), received, batch.Quantity, []);

    private static PrintBatchReceiving? BySerials(
        PrintBatch batch, SerialSchema schema, IEnumerable<ReceivedSerialRange> ranges)
    {
        if (!SerialNumberCodec.TryParseSequence(batch.SerialFrom, schema, out var batchFrom) ||
            !SerialNumberCodec.TryParseSequence(batch.SerialTo, schema, out var batchTo))
        {
            return null;
        }

        var remaining = new List<SerialSpan>();
        var next = batchFrom;
        foreach (var range in ranges.Where(r => r.SeqFrom <= batchTo && r.SeqTo >= batchFrom).OrderBy(r => r.SeqFrom))
        {
            AddRemaining(next, range.SeqFrom - 1);
            next = Math.Max(next, range.SeqTo + 1);
        }

        AddRemaining(next, batchTo);
        var total = batchTo - batchFrom + 1;
        var received = total - remaining.Sum(r => r.Count);
        return new PrintBatchReceiving(PrintBatchReceivingStatus.Of(received, total), received, total, remaining);

        void AddRemaining(long from, long to)
        {
            if (from <= to)
            {
                remaining.Add(new SerialSpan(
                    SerialNumberCodec.Format(from, schema), SerialNumberCodec.Format(to, schema), to - from + 1));
            }
        }
    }
}

using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

internal static class CustodyStockLedger
{
    public static async Task AddAndMergeAvailableRangeAsync(
        CustodyDbContext db,
        long templateId,
        long custodianId,
        long seqFrom,
        long seqTo,
        SerialSchema schema,
        CancellationToken ct)
    {
        var dbNeighbors = await db.SerialHoldings
            .Where(h => h.TemplateId == templateId &&
                h.CustodianId == custodianId &&
                h.Status == "AVAILABLE" &&
                ((seqFrom > 0 && h.SeqTo == seqFrom - 1) || (seqTo < long.MaxValue && h.SeqFrom == seqTo + 1)))
            .ToListAsync(ct);

        var trackedNeighbors = db.ChangeTracker.Entries<SerialHolding>()
            .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Unchanged)
            .Select(e => e.Entity)
            .Where(h => h.TemplateId == templateId &&
                h.CustodianId == custodianId &&
                h.Status == "AVAILABLE" &&
                ((seqFrom > 0 && h.SeqTo == seqFrom - 1) || (seqTo < long.MaxValue && h.SeqFrom == seqTo + 1)));

        var neighbors = dbNeighbors
            .Where(h => db.Entry(h).State != EntityState.Deleted)
            .Concat(trackedNeighbors)
            .Distinct()
            .ToList();

        foreach (var neighbor in neighbors)
        {
            seqFrom = Math.Min(seqFrom, neighbor.SeqFrom);
            seqTo = Math.Max(seqTo, neighbor.SeqTo);
        }

        if (neighbors.Count == 0)
        {
            db.SerialHoldings.Add(CreateHolding(templateId, custodianId, seqFrom, seqTo, schema, "AVAILABLE", null));
            return;
        }

        var keeper = neighbors[0];
        keeper.SeqFrom = seqFrom;
        keeper.SeqTo = seqTo;
        keeper.SerialFrom = SerialNumberCodec.Format(seqFrom, schema);
        keeper.SerialTo = SerialNumberCodec.Format(seqTo, schema);

        for (var i = 1; i < neighbors.Count; i++)
        {
            db.SerialHoldings.Remove(neighbors[i]);
        }
    }

    /// <summary>
    /// Takes a serial range out of a custodian's loaded AVAILABLE holdings, keeping whatever is left on
    /// either side available. Returns false, changing nothing, when no single holding covers the range.
    /// </summary>
    public static bool TryTakeAvailableRange(
        CustodyDbContext db,
        List<SerialHolding> available,
        long seqFrom,
        long seqTo,
        SerialSchema schema)
    {
        var source = available.SingleOrDefault(h => h.SeqFrom <= seqFrom && seqTo <= h.SeqTo);
        if (source is null)
        {
            return false;
        }

        available.Remove(source);
        db.SerialHoldings.Remove(source);

        if (source.SeqFrom < seqFrom)
        {
            KeepAvailable(source.SeqFrom, seqFrom - 1);
        }

        if (seqTo < source.SeqTo)
        {
            KeepAvailable(seqTo + 1, source.SeqTo);
        }

        return true;

        void KeepAvailable(long from, long to)
        {
            var rest = CreateHolding(source.TemplateId, source.CustodianId, from, to, schema, "AVAILABLE", null);
            db.SerialHoldings.Add(rest);
            available.Add(rest);
        }
    }

    public static async Task<QuantityBalance> GetOrCreateBalanceAsync(
        CustodyDbContext db,
        Dictionary<long, QuantityBalance> cache,
        long templateId,
        long custodianId,
        long managementUnitId,
        CancellationToken ct)
    {
        if (cache.TryGetValue(templateId, out var cached))
        {
            return cached;
        }

        var existing = await db.QuantityBalances.SingleOrDefaultAsync(
            b => b.TemplateId == templateId && b.CustodianId == custodianId, ct);
        if (existing is null)
        {
            existing = new QuantityBalance
            {
                TemplateId = templateId,
                CustodianId = custodianId,
                ManagementUnitId = managementUnitId
            };
            db.QuantityBalances.Add(existing);
        }

        cache[templateId] = existing;
        return existing;
    }

    public static SerialHolding CreateHolding(
        long templateId,
        long custodianId,
        long seqFrom,
        long seqTo,
        SerialSchema schema,
        string status,
        long? lockedByAllocationId) => new()
        {
            TemplateId = templateId,
            CustodianId = custodianId,
            SeqFrom = seqFrom,
            SeqTo = seqTo,
            SerialFrom = SerialNumberCodec.Format(seqFrom, schema),
            SerialTo = SerialNumberCodec.Format(seqTo, schema),
            Status = status,
            LockedByAllocationId = lockedByAllocationId
        };

    public static bool IsSerialized(PublicationTemplate template) =>
        template.CertificateDetail?.TrackingMode == "SERIALIZED";

    public static (long SeqFrom, long SeqTo, int Count) ParseValidatedRange(
        string? serialFrom,
        string? serialTo,
        int quantity,
        SerialSchema schema,
        string fieldPrefix = "")
    {
        if (!SerialNumberCodec.TryParseSequence(serialFrom, schema, out var seqFrom) ||
            !SerialNumberCodec.TryParseSequence(serialTo, schema, out var seqTo) ||
            seqFrom > seqTo)
        {
            throw Invalid($"{fieldPrefix}SerialFrom", "Provide an ordered serial range matching the template's serial schema.");
        }

        var countLong = seqTo - seqFrom + 1;
        if (countLong > int.MaxValue || countLong < quantity || countLong % quantity != 0)
        {
            throw Invalid($"{fieldPrefix}Quantity", "Serial range count must be a positive multiple of quantity.");
        }

        return (seqFrom, seqTo, (int)countLong);
    }

    public static void EnsureNoInternalSerialOverlaps(
        IEnumerable<(long TemplateId, long SeqFrom, long SeqTo)> ranges,
        string conflictMessage)
    {
        foreach (var group in ranges.GroupBy(r => r.TemplateId))
        {
            var ordered = group.OrderBy(r => r.SeqFrom).ToArray();
            for (var i = 1; i < ordered.Length; i++)
            {
                if (ordered[i - 1].SeqTo >= ordered[i].SeqFrom)
                {
                    throw new CustodyConflictException(conflictMessage);
                }
            }
        }
    }

    public static ValidationException Invalid(string field, string message) =>
        new([new ValidationFailure(field, message)]);
}

using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Stock;

internal sealed class CustodyStock(CustodyDbContext db)
{
    private const string Available = "AVAILABLE";
    private const string InTransit = "IN_TRANSIT";

    public async Task ReceiveAsync(
        long custodianId,
        IEnumerable<StockLine> lines,
        IReadOnlyDictionary<long, CatalogTemplateSnapshot> templates,
        CancellationToken ct)
    {
        foreach (var line in lines)
        {
            switch (line)
            {
                case SerialLine serials:
                    await AddAvailableAsync(custodianId, serials, ct);
                    break;
                case QuantityLine units:
                    var unitId = templates[line.TemplateId].Template.ManagementUnitId;
                    (await GetOrAddBalanceAsync(line.TemplateId, custodianId, unitId, ct)).AvailableQuantity += units.Quantity;
                    break;
            }
        }
    }

    public async Task ReserveAsync(
        StockVoucher voucher,
        IEnumerable<StockLine> lines,
        IReadOnlyDictionary<long, CatalogTemplateSnapshot> templates,
        CancellationToken ct)
    {
        var voucherId = GetVoucherId(voucher);
        foreach (var line in lines)
        {
            switch (line)
            {
                case SerialLine serials:
                    var schema = templates[line.TemplateId].SerialSchema
                        ?? throw new InvalidOperationException($"Template {line.TemplateId} has no serial schema.");
                    await TakeAvailableAsync(voucher.GiverId, serials, schema, ct);
                    var holding = NewHolding(voucher.GiverId, serials, InTransit);
                    holding.LockedByAllocationId = voucher.Allocation is null ? null : voucherId;
                    holding.LockedByRecallId = voucher.Recall is null ? null : voucherId;
                    db.SerialHoldings.Add(holding);
                    break;
                case QuantityLine units:
                    var balance = await FindBalanceAsync(line.TemplateId, voucher.GiverId, ct);
                    var available = balance?.AvailableQuantity ?? 0;
                    if (balance is null || available < units.Quantity)
                    {
                        throw new CustodyConflictException(
                            $"Line {line.Number}: {units.Quantity} needed, but only {available} available.");
                    }

                    balance.AvailableQuantity -= units.Quantity;
                    balance.InTransitQuantity += units.Quantity;
                    break;
            }
        }
    }

    public async Task ReleaseAsync(
        StockVoucher voucher,
        long toCustodianId,
        IReadOnlyCollection<StockLine> lines,
        CancellationToken ct)
    {
        var voucherId = GetVoucherId(voucher);
        var held = await db.SerialHoldings
            .Where(voucher.Allocation is not null
                ? h => h.LockedByAllocationId == voucherId
                : h => h.LockedByRecallId == voucherId)
            .ToListAsync(ct);
        var serialLines = lines.OfType<SerialLine>().ToList();
        if (!held.Select(h => (h.TemplateId, h.SeqFrom, h.SeqTo)).ToHashSet()
            .SetEquals(serialLines.Select(l => (l.TemplateId, l.SeqFrom, l.SeqTo))))
        {
            throw new InvalidOperationException("The voucher's serials do not match its stock in transit.");
        }

        db.SerialHoldings.RemoveRange(held);
        foreach (var line in serialLines)
        {
            await AddAvailableAsync(toCustodianId, line, ct);
        }

        foreach (var line in lines.OfType<QuantityLine>())
        {
            var giver = await FindBalanceAsync(line.TemplateId, voucher.GiverId, ct);
            if (giver is null || giver.InTransitQuantity < line.Quantity)
            {
                throw new InvalidOperationException($"Less stock of template {line.TemplateId} is in transit than the voucher says.");
            }

            giver.InTransitQuantity -= line.Quantity;
            var receiver = await GetOrAddBalanceAsync(line.TemplateId, toCustodianId, giver.ManagementUnitId, ct);
            receiver.AvailableQuantity += line.Quantity;
        }
    }

    public async Task<long> CountAvailableAsync(long custodianId, long templateId, CancellationToken ct) =>
        await db.SerialHoldings
            .Where(h => h.TemplateId == templateId && h.CustodianId == custodianId && h.Status == Available)
            .SumAsync(h => h.SeqTo - h.SeqFrom + 1, ct) +
        await db.QuantityBalances
            .Where(b => b.TemplateId == templateId && b.CustodianId == custodianId)
            .SumAsync(b => (long)b.AvailableQuantity, ct);

    private async Task AddAvailableAsync(long custodianId, SerialLine line, CancellationToken ct)
    {
        var (before, after) = (line.SeqFrom - 1, line.SeqTo + 1);
        var neighbors = await LoadHoldingsAsync(
            h => h.TemplateId == line.TemplateId && h.CustodianId == custodianId && h.Status == Available &&
                (h.SeqTo == before || h.SeqFrom == after),
            ct);
        if (neighbors.Count == 0)
        {
            db.SerialHoldings.Add(NewHolding(custodianId, line, Available));
            return;
        }

        var left = neighbors.SingleOrDefault(h => h.SeqTo == before);
        var right = neighbors.SingleOrDefault(h => h.SeqFrom == after);
        var (seqTo, serialTo) = right is null ? (line.SeqTo, line.SerialTo) : (right.SeqTo, right.SerialTo);
        if (left is null)
        {
            (right!.SeqFrom, right.SerialFrom) = (line.SeqFrom, line.SerialFrom);
            return;
        }

        (left.SeqTo, left.SerialTo) = (seqTo, serialTo);
        if (right is not null)
        {
            db.SerialHoldings.Remove(right);
        }
    }

    private async Task TakeAvailableAsync(long custodianId, SerialLine line, SerialSchema schema, CancellationToken ct)
    {
        var source = (await LoadHoldingsAsync(
                h => h.TemplateId == line.TemplateId && h.CustodianId == custodianId && h.Status == Available &&
                    h.SeqFrom <= line.SeqFrom && h.SeqTo >= line.SeqTo,
                ct))
            .SingleOrDefault()
            ?? throw new CustodyConflictException(
                $"Line {line.Number}: serials {line.SerialFrom} to {line.SerialTo} are not all available.");

        db.SerialHoldings.Remove(source);
        if (source.SeqFrom < line.SeqFrom)
        {
            var (seq, serial) = (line.SeqFrom - 1, SerialNumberCodec.Format(line.SeqFrom - 1, schema));
            db.SerialHoldings.Add(NewHolding(
                custodianId, line with { SeqFrom = source.SeqFrom, SerialFrom = source.SerialFrom, SeqTo = seq, SerialTo = serial }, Available));
        }

        if (line.SeqTo < source.SeqTo)
        {
            var (seq, serial) = (line.SeqTo + 1, SerialNumberCodec.Format(line.SeqTo + 1, schema));
            db.SerialHoldings.Add(NewHolding(
                custodianId, line with { SeqFrom = seq, SerialFrom = serial, SeqTo = source.SeqTo, SerialTo = source.SerialTo }, Available));
        }
    }

    private async Task<List<SerialHolding>> LoadHoldingsAsync(
        Expression<Func<SerialHolding, bool>> match, CancellationToken ct)
    {
        await db.SerialHoldings.Where(match).LoadAsync(ct);
        return [.. db.SerialHoldings.Local.Where(match.Compile())];
    }

    private static SerialHolding NewHolding(long custodianId, SerialLine line, string status) => new()
    {
        TemplateId = line.TemplateId,
        CustodianId = custodianId,
        SeqFrom = line.SeqFrom,
        SeqTo = line.SeqTo,
        SerialFrom = line.SerialFrom,
        SerialTo = line.SerialTo,
        Status = status
    };

    private ValueTask<QuantityBalance?> FindBalanceAsync(long templateId, long custodianId, CancellationToken ct) =>
        db.QuantityBalances.FindAsync([templateId, custodianId], ct);

    private async Task<QuantityBalance> GetOrAddBalanceAsync(
        long templateId, long custodianId, long managementUnitId, CancellationToken ct)
    {
        if (await FindBalanceAsync(templateId, custodianId, ct) is { } existing)
        {
            return existing;
        }

        var balance = new QuantityBalance
        {
            TemplateId = templateId,
            CustodianId = custodianId,
            ManagementUnitId = managementUnitId
        };
        db.QuantityBalances.Add(balance);
        return balance;
    }

    private long GetVoucherId(StockVoucher voucher)
    {
        object entity = (object?)voucher.Allocation ?? voucher.Recall!;
        var entry = db.Entry(entity);
        return entry.State == EntityState.Detached
            ? throw new InvalidOperationException("Add the voucher to the context before moving its stock.")
            : (long)entry.Property("Id").CurrentValue!;
    }
}

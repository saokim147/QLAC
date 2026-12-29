using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Stock;

internal sealed class CustodyStock(CustodyDbContext db)
{
    private const string Available = "AVAILABLE";
    private const string InTransit = "IN_TRANSIT";
    private const string Issued = "ISSUED";
    private const string WithAgent = "WITH_AGENT";
    private const string Lost = "LOST";
    private const string Damaged = "DAMAGED";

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
                    await AddFreeAsync(new StockPlace(custodianId), serials, ct);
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
                    await TakeFreeAsync(voucher.Source, serials, templates, ct);
                    var holding = NewHolding(voucher.Source, serials, voucher.Declaration is null ? InTransit : Issued);
                    holding.LockedByAllocationId = voucher.Allocation is null ? null : voucherId;
                    holding.LockedByRecallId = voucher.Recall is null ? null : voucherId;
                    holding.TemporaryDeclarationId = voucher.Declaration is null ? null : voucherId;
                    db.SerialHoldings.Add(holding);
                    break;
                case QuantityLine units:
                    var balance = await TakeFreeAsync(voucher.Source, units, ct);
                    AddHeld(balance, voucher, units.Quantity);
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
        var heldSerials = await db.SerialHoldings
            .Where(voucher.Allocation is not null
                ? h => h.LockedByAllocationId == voucherId
                : voucher.Recall is not null
                    ? h => h.LockedByRecallId == voucherId
                    : h => h.TemporaryDeclarationId == voucherId)
            .ToListAsync(ct);
        var serialLines = lines.OfType<SerialLine>().ToList();
        if (!heldSerials.Select(h => (h.TemplateId, h.SeqFrom, h.SeqTo)).ToHashSet()
            .SetEquals(serialLines.Select(l => (l.TemplateId, l.SeqFrom, l.SeqTo))))
        {
            throw new InvalidOperationException("The voucher's serials do not match the stock it holds.");
        }

        var receiver = new StockPlace(toCustodianId, voucher.Declaration?.RetailAgentId);
        db.SerialHoldings.RemoveRange(heldSerials);
        foreach (var line in serialLines)
        {
            await AddFreeAsync(receiver, line, ct);
        }

        foreach (var line in lines.OfType<QuantityLine>())
        {
            var giver = await FindBalanceAsync(line.TemplateId, voucher.GiverId, ct);
            var held = voucher.Declaration is null ? giver?.InTransitQuantity : giver?.IssuedQuantity;
            if (giver is null || held < line.Quantity)
            {
                throw new InvalidOperationException($"The voucher holds more of template {line.TemplateId} than its giver has set aside.");
            }

            AddHeld(giver, voucher, -line.Quantity);
            await AddFreeAsync(receiver, line, giver.ManagementUnitId, ct);
        }
    }

    public async Task EnsureFreeAsync(
        StockPlace place,
        IEnumerable<StockLine> lines,
        IReadOnlyDictionary<long, CatalogTemplateSnapshot> templates,
        CancellationToken ct)
    {
        foreach (var line in lines)
        {
            switch (line)
            {
                case SerialLine serials:
                    await FindFreeAsync(place, serials, ct);
                    break;
                case QuantityLine units:
                    await FindFreeBalanceAsync(place, units, ct);
                    break;
            }
        }
    }

    public async Task WriteOffAsync(
        LossReport report,
        IEnumerable<StockLine> lines,
        IReadOnlyDictionary<long, CatalogTemplateSnapshot> templates,
        CancellationToken ct)
    {
        var place = new StockPlace(report.CustodianId, report.RetailAgentId);
        var isLost = report.Kind == LossReportKind.Lost;
        foreach (var line in lines)
        {
            switch (line)
            {
                case SerialLine serials:
                    await TakeFreeAsync(place, serials, templates, ct);
                    var holding = NewHolding(new StockPlace(report.CustodianId), serials, isLost ? Lost : Damaged);
                    holding.LossReportId = report.Id;
                    db.SerialHoldings.Add(holding);
                    break;
                case QuantityLine units:
                    var balance = await TakeFreeAsync(place, units, ct);
                    if (isLost)
                    {
                        balance.LostQuantity += units.Quantity;
                    }
                    else
                    {
                        balance.DamagedQuantity += units.Quantity;
                    }

                    break;
            }
        }
    }

    public async Task MoveAsync(
        StockPlace from,
        StockPlace to,
        IEnumerable<StockLine> lines,
        IReadOnlyDictionary<long, CatalogTemplateSnapshot> templates,
        CancellationToken ct)
    {
        foreach (var line in lines)
        {
            switch (line)
            {
                case SerialLine serials:
                    await TakeFreeAsync(from, serials, templates, ct);
                    await AddFreeAsync(to, serials, ct);
                    break;
                case QuantityLine units:
                    var giver = await TakeFreeAsync(from, units, ct);
                    await AddFreeAsync(to, units, giver.ManagementUnitId, ct);
                    break;
            }
        }
    }

    public Task<bool> IsHeldByAgentAsync(long agentId, CancellationToken ct) =>
        db.SerialHoldings.Where(h => h.RetailAgentId == agentId && h.Status == WithAgent).Select(h => h.Id)
            .Concat(db.AgentQuantityBalances.Where(b => b.RetailAgentId == agentId && b.HeldQuantity > 0).Select(b => b.TemplateId))
            .AnyAsync(ct);

    public async Task<long> CountAvailableAsync(long custodianId, long templateId, CancellationToken ct) =>
        await db.SerialHoldings
            .Where(h => h.TemplateId == templateId && h.CustodianId == custodianId && h.Status == Available)
            .SumAsync(h => h.SeqTo - h.SeqFrom + 1, ct) +
        await db.QuantityBalances
            .Where(b => b.TemplateId == templateId && b.CustodianId == custodianId)
            .SumAsync(b => (long)b.AvailableQuantity, ct);

    private static void AddHeld(QuantityBalance balance, StockVoucher voucher, int quantity)
    {
        if (voucher.Declaration is null)
        {
            balance.InTransitQuantity += quantity;
        }
        else
        {
            balance.IssuedQuantity += quantity;
        }
    }

    private async Task<QuantityBalance> TakeFreeAsync(StockPlace place, QuantityLine line, CancellationToken ct)
    {
        var (balance, agentBalance) = await FindFreeBalanceAsync(place, line, ct);
        if (agentBalance is null)
        {
            balance.AvailableQuantity -= line.Quantity;
        }
        else
        {
            agentBalance.HeldQuantity -= line.Quantity;
        }

        return balance;
    }

    private async Task<(QuantityBalance Balance, AgentQuantityBalance? Agent)> FindFreeBalanceAsync(
        StockPlace place, QuantityLine line, CancellationToken ct)
    {
        var balance = await FindBalanceAsync(line.TemplateId, place.CustodianId, ct);
        var agentBalance = place.RetailAgentId is { } agentId
            ? await FindAgentBalanceAsync(line.TemplateId, place.CustodianId, agentId, ct)
            : null;
        var free = (place.RetailAgentId is null ? balance?.AvailableQuantity : agentBalance?.HeldQuantity) ?? 0;
        if (balance is null || free < line.Quantity)
        {
            throw new CustodyConflictException($"Line {line.Number}: {line.Quantity} needed, but only {free} available.");
        }

        return (balance, agentBalance);
    }

    private async Task AddFreeAsync(StockPlace place, QuantityLine line, long managementUnitId, CancellationToken ct)
    {
        if (place.RetailAgentId is not { } agentId)
        {
            (await GetOrAddBalanceAsync(line.TemplateId, place.CustodianId, managementUnitId, ct)).AvailableQuantity += line.Quantity;
            return;
        }

        var balance = await FindAgentBalanceAsync(line.TemplateId, place.CustodianId, agentId, ct);
        if (balance is null)
        {
            balance = new AgentQuantityBalance
            {
                TemplateId = line.TemplateId,
                CustodianId = place.CustodianId,
                RetailAgentId = agentId
            };
            db.AgentQuantityBalances.Add(balance);
        }

        balance.HeldQuantity += line.Quantity;
    }

    private async Task AddFreeAsync(StockPlace place, SerialLine line, CancellationToken ct)
    {
        var (custodianId, agentId, status) = (place.CustodianId, place.RetailAgentId, FreeStatus(place));
        var (before, after) = (line.SeqFrom - 1, line.SeqTo + 1);
        var neighbors = await LoadHoldingsAsync(
            h => h.TemplateId == line.TemplateId && h.CustodianId == custodianId && h.RetailAgentId == agentId && h.Status == status &&
                (h.SeqTo == before || h.SeqFrom == after),
            ct);
        if (neighbors.Count == 0)
        {
            db.SerialHoldings.Add(NewHolding(place, line, status));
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

    private async Task TakeFreeAsync(
        StockPlace place,
        SerialLine line,
        IReadOnlyDictionary<long, CatalogTemplateSnapshot> templates,
        CancellationToken ct)
    {
        var schema = templates[line.TemplateId].SerialSchema
            ?? throw new InvalidOperationException($"Template {line.TemplateId} has no serial schema.");
        var status = FreeStatus(place);
        var source = await FindFreeAsync(place, line, ct);

        db.SerialHoldings.Remove(source);
        if (source.SeqFrom < line.SeqFrom)
        {
            var (seq, serial) = (line.SeqFrom - 1, SerialNumberCodec.Format(line.SeqFrom - 1, schema));
            db.SerialHoldings.Add(NewHolding(
                place, line with { SeqFrom = source.SeqFrom, SerialFrom = source.SerialFrom, SeqTo = seq, SerialTo = serial }, status));
        }

        if (line.SeqTo < source.SeqTo)
        {
            var (seq, serial) = (line.SeqTo + 1, SerialNumberCodec.Format(line.SeqTo + 1, schema));
            db.SerialHoldings.Add(NewHolding(
                place, line with { SeqFrom = seq, SerialFrom = serial, SeqTo = source.SeqTo, SerialTo = source.SerialTo }, status));
        }
    }

    private async Task<SerialHolding> FindFreeAsync(StockPlace place, SerialLine line, CancellationToken ct)
    {
        var (custodianId, agentId, status) = (place.CustodianId, place.RetailAgentId, FreeStatus(place));
        return (await LoadHoldingsAsync(
                h => h.TemplateId == line.TemplateId && h.CustodianId == custodianId && h.RetailAgentId == agentId && h.Status == status &&
                    h.SeqFrom <= line.SeqFrom && h.SeqTo >= line.SeqTo,
                ct))
            .SingleOrDefault()
            ?? throw new CustodyConflictException(
                $"Line {line.Number}: serials {line.SerialFrom} to {line.SerialTo} are not all available.");
    }

    private async Task<List<SerialHolding>> LoadHoldingsAsync(
        Expression<Func<SerialHolding, bool>> match, CancellationToken ct)
    {
        await db.SerialHoldings.Where(match).LoadAsync(ct);
        return [.. db.SerialHoldings.Local.Where(match.Compile())];
    }

    private static SerialHolding NewHolding(StockPlace place, SerialLine line, string status) => new()
    {
        TemplateId = line.TemplateId,
        CustodianId = place.CustodianId,
        RetailAgentId = place.RetailAgentId,
        SeqFrom = line.SeqFrom,
        SeqTo = line.SeqTo,
        SerialFrom = line.SerialFrom,
        SerialTo = line.SerialTo,
        Status = status
    };

    private static string FreeStatus(StockPlace place) => place.RetailAgentId is null ? Available : WithAgent;

    private ValueTask<AgentQuantityBalance?> FindAgentBalanceAsync(
        long templateId, long custodianId, long agentId, CancellationToken ct) =>
        db.AgentQuantityBalances.FindAsync([templateId, custodianId, agentId], ct);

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
        object entity = (object?)voucher.Allocation ?? (object?)voucher.Recall ?? voucher.Declaration!;
        var entry = db.Entry(entity);
        return entry.State == EntityState.Detached
            ? throw new InvalidOperationException("Add the voucher to the context before moving its stock.")
            : (long)entry.Property("Id").CurrentValue!;
    }
}

using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Checks and stock movements shared by the recall commands.</summary>
internal static class RecallRules
{
    public static string RequireOperator(ActorContext actor) =>
        actor.CanOperateCustody
            ? actor.RequireUsername()
            : throw new ForbiddenAccessException("Custody operator permission is required.");

    public static Task<Recall?> LoadAsync(CustodyDbContext db, long id, CancellationToken ct) =>
        db.Recalls
            .Include(r => r.Lines)
            .Include(r => r.Returns.OrderBy(x => x.Id)).ThenInclude(x => x.Lines)
            .AsSplitQuery()
            .SingleOrDefaultAsync(r => r.Id == id, ct);

    public static void EnsureStatus(Recall recall, string expected)
    {
        if (recall.Status != expected)
        {
            throw new CustodyConflictException($"This step needs a recall in status {expected}, but it is {recall.Status}.");
        }
    }

    public static void EnsureSuperior(Recall recall, long custodianId)
    {
        if (recall.SuperiorCustodianId != custodianId)
        {
            throw new CustodyConflictException("Only the recalling superior can do this step.");
        }
    }

    public static void EnsureSubordinate(Recall recall, long custodianId)
    {
        if (recall.SubordinateCustodianId != custodianId)
        {
            throw new CustodyConflictException("Only the subordinate being recalled can do this step.");
        }
    }

    public static void Close(Recall recall, string status, string closedBy, string? reason)
    {
        recall.Status = status;
        recall.ClosedBy = closedBy;
        recall.ClosedAt = DateTimeOffset.UtcNow;
        recall.CloseReason = reason;
    }

    public static async Task<CatalogTemplateSnapshot> GetTemplateAsync(
        IMessageBus bus, long templateId, string field, CancellationToken ct) =>
        await bus.InvokeAsync<CatalogTemplateSnapshot?>(new GetTemplateSnapshot(templateId), ct)
            ?? throw CustodyStockLedger.Invalid(field, "Unknown template.");

    /// <summary>
    /// Moves the stock of the open return out of transit and makes it available to a custodian: the
    /// superior when the recall is confirmed, the subordinate again when the return is sent back.
    /// </summary>
    public static async Task ReleaseReturnedStockAsync(
        CustodyDbContext db,
        IMessageBus bus,
        Recall recall,
        long toCustodianId,
        CancellationToken ct)
    {
        var locked = await db.SerialHoldings
            .Where(h => h.LockedByRecallId == recall.Id)
            .OrderBy(h => h.TemplateId)
            .ThenBy(h => h.SeqFrom)
            .ToListAsync(ct);
        var balances = new Dictionary<long, QuantityBalance>();

        foreach (var group in recall.Returns[^1].Lines.GroupBy(l => l.TemplateId))
        {
            var snapshot = await GetTemplateAsync(bus, group.Key, nameof(RecallLine.TemplateId), ct);
            if (CustodyStockLedger.IsSerialized(snapshot.Template))
            {
                foreach (var holding in locked.Where(h => h.TemplateId == group.Key))
                {
                    db.SerialHoldings.Remove(holding);
                    await CustodyStockLedger.AddAndMergeAvailableRangeAsync(
                        db, group.Key, toCustodianId, holding.SeqFrom, holding.SeqTo, snapshot.SerialSchema!, ct);
                }

                continue;
            }

            var quantity = group.Sum(l => l.Quantity);
            var source = await db.QuantityBalances.SingleAsync(
                b => b.TemplateId == group.Key && b.CustodianId == recall.SubordinateCustodianId, ct);
            source.InTransitQuantity -= quantity;

            var target = await CustodyStockLedger.GetOrCreateBalanceAsync(
                db, balances, group.Key, toCustodianId, snapshot.Template.ManagementUnitId, ct);
            target.AvailableQuantity += quantity;
        }
    }
}

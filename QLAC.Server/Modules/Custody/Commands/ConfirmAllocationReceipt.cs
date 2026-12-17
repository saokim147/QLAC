using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record ConfirmAllocationReceiptRequest(
    long ConfirmedByCustodianId,
    string? ConfirmedBy = null);

public sealed record ConfirmAllocationReceipt(
    long AllocationId,
    long ConfirmedByCustodianId,
    string? ConfirmedBy = null);

public sealed class ConfirmAllocationReceiptValidator : AbstractValidator<ConfirmAllocationReceipt>
{
    public ConfirmAllocationReceiptValidator()
    {
        RuleFor(x => x.AllocationId).GreaterThan(0);
        RuleFor(x => x.ConfirmedByCustodianId).GreaterThan(0);
    }
}

public static class ConfirmAllocationReceiptHandler
{
    public static async Task<bool> Handle(
        ConfirmAllocationReceipt command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.CanOperateCustody)
        {
            throw new ForbiddenAccessException("Custody operator permission is required.");
        }

        var confirmedBy = actor.RequireUsername();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var allocation = await db.Allocations
                .Include(a => a.Lines)
                .SingleOrDefaultAsync(a => a.Id == command.AllocationId, ct);
            if (allocation is null)
            {
                return false;
            }

            if (allocation.Status == "CONFIRMED")
            {
                throw new CustodyConflictException("Allocation receipt has already been confirmed.");
            }

            if (!actor.CanAccessCustodian(allocation.ToCustodianId))
            {
                throw new ForbiddenAccessException("You can only confirm allocations addressed to your assigned custodian.");
            }

            if (allocation.ToCustodianId != command.ConfirmedByCustodianId)
            {
                throw new CustodyConflictException("Only the designated recipient custodian can confirm this allocation.");
            }

            var schemas = new Dictionary<long, SerialSchema>();
            var templates = new Dictionary<long, PublicationTemplate>();
            foreach (var templateId in allocation.Lines.Select(l => l.TemplateId).Distinct())
            {
                var snapshot = await bus.InvokeAsync<CatalogTemplateSnapshot?>(new GetTemplateSnapshot(templateId), ct)
                    ?? throw new InvalidOperationException($"Template {templateId} referenced by allocation {allocation.Id} was not found.");
                templates[templateId] = snapshot.Template;
                if (snapshot.SerialSchema is { } schema)
                {
                    schemas[templateId] = schema;
                }
            }

            var lockedHoldings = await db.SerialHoldings
                .Where(h => h.LockedByAllocationId == allocation.Id)
                .OrderBy(h => h.TemplateId)
                .ThenBy(h => h.SeqFrom)
                .ToListAsync(ct);

            foreach (var locked in lockedHoldings)
            {
                db.SerialHoldings.Remove(locked);
                await CustodyStockLedger.AddAndMergeAvailableRangeAsync(
                    db,
                    locked.TemplateId,
                    allocation.ToCustodianId,
                    locked.SeqFrom,
                    locked.SeqTo,
                    schemas[locked.TemplateId],
                    ct);
            }

            var senderBalances = new Dictionary<long, QuantityBalance>();
            var recipientBalances = new Dictionary<long, QuantityBalance>();

            foreach (var line in allocation.Lines.Where(l => l.SeqFrom is null))
            {
                if (!senderBalances.TryGetValue(line.TemplateId, out var senderBalance))
                {
                    senderBalance = await db.QuantityBalances.SingleOrDefaultAsync(
                        b => b.TemplateId == line.TemplateId && b.CustodianId == allocation.FromCustodianId, ct)
                        ?? throw new InvalidOperationException($"Missing sender in-transit balance for template {line.TemplateId}.");
                    senderBalances[line.TemplateId] = senderBalance;
                }

                if (senderBalance.InTransitQuantity < line.Quantity)
                {
                    throw new InvalidOperationException($"In-transit balance underflow for template {line.TemplateId}.");
                }

                senderBalance.InTransitQuantity -= line.Quantity;

                var recipientBalance = await CustodyStockLedger.GetOrCreateBalanceAsync(
                    db,
                    recipientBalances,
                    line.TemplateId,
                    allocation.ToCustodianId,
                    templates[line.TemplateId].ManagementUnitId,
                    ct);
                recipientBalance.AvailableQuantity += line.Quantity;
            }

            allocation.Status = "CONFIRMED";
            allocation.ConfirmedBy = confirmedBy;
            allocation.ConfirmedAt = DateTimeOffset.UtcNow;

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return true;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }
}

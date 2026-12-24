using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;

namespace QLAC.Server.Modules.Custody.Commands;

/// <param name="ConfirmedByCustodianId">The recipient.</param>
/// <param name="ConfirmedBy">Ignored; the signed-in user is recorded.</param>
/// <param name="ExpectedAdjustments">
/// How many adjustments the recipient has seen. The confirmation is refused if there are more, so nobody
/// confirms figures that changed after the page was opened. Not checked when left out.
/// </param>
public sealed record ConfirmAllocationReceiptRequest(
    long ConfirmedByCustodianId,
    string? ConfirmedBy = null,
    int? ExpectedAdjustments = null);

public sealed record ConfirmAllocationReceipt(
    long AllocationId,
    long ConfirmedByCustodianId,
    string? ConfirmedBy = null,
    int? ExpectedAdjustments = null);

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
            var allocation = await AllocationRules.LoadLockedAsync(db, command.AllocationId, ct);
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

            if (command.ExpectedAdjustments is { } expected && expected != allocation.Adjustments.Count)
            {
                throw new CustodyConflictException("The sender adjusted this allocation. Reload it and check the new figures.");
            }

            await new CustodyStock(db).ReleaseAsync(
                StockVoucher.Of(allocation), allocation.ToCustodianId, allocation.ToStockLines(), ct);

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

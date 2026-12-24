using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>The recipient, agent and lines replace the allocation's current ones completely.</summary>
public sealed record AdjustAllocationRequest(
    long ActingCustodianId,
    long ToCustodianId,
    string Reason,
    IReadOnlyList<AllocationLineInput> Lines,
    string? ReceivingAgentCode = null);

/// <summary>The sender corrects an allocation whose handover differed from it, before the recipient confirms (AC01.11).</summary>
public sealed record AdjustAllocation(long AllocationId, AdjustAllocationRequest Request);

public sealed class AdjustAllocationValidator : AbstractValidator<AdjustAllocation>
{
    public AdjustAllocationValidator()
    {
        RuleFor(x => x.Request.ActingCustodianId).GreaterThan(0).OverridePropertyName(nameof(AdjustAllocationRequest.ActingCustodianId));
        RuleFor(x => x.Request.ToCustodianId).GreaterThan(0).OverridePropertyName(nameof(AdjustAllocationRequest.ToCustodianId));
        RuleFor(x => x.Request.Reason).NotEmpty().OverridePropertyName(nameof(AdjustAllocationRequest.Reason));
        RuleFor(x => x.Request.Lines).NotEmpty().OverridePropertyName(nameof(AdjustAllocationRequest.Lines));
        RuleForEach(x => x.Request.Lines)
            .SetValidator(new AllocationLineInputValidator())
            .OverridePropertyName(nameof(AdjustAllocationRequest.Lines));
    }
}

public static class AdjustAllocationHandler
{
    public static async Task<bool> Handle(
        AdjustAllocation command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var request = command.Request;
        var actor = actorAccessor.Current;
        if (!actor.CanOperateCustody)
        {
            throw new ForbiddenAccessException("Custody operator permission is required.");
        }

        var adjustedBy = actor.RequireUsername();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var allocation = await AllocationRules.LoadLockedAsync(db, command.AllocationId, ct);
            if (allocation is null)
            {
                return false;
            }

            if (!actor.CanAccessCustodian(allocation.FromCustodianId))
            {
                throw new ForbiddenAccessException("You can only adjust allocations from your assigned custodian.");
            }

            if (allocation.FromCustodianId != request.ActingCustodianId)
            {
                throw new CustodyConflictException("Only the sender can adjust this allocation.");
            }

            if (allocation.Status != "PENDING_CONFIRMATION")
            {
                throw new CustodyConflictException("A confirmed allocation cannot be adjusted. Recall the stock instead.");
            }

            if (allocation.AllocationRequestId is not null && allocation.ToCustodianId != request.ToCustodianId)
            {
                throw new CustodyConflictException("This allocation answers a request, so it must stay with the custodian that asked.");
            }

            var reservedLines = allocation.ToStockLines();
            var alreadyAllocated = allocation.Lines.Select(l => l.TemplateId).ToHashSet();
            allocation.Adjustments.Add(new AllocationAdjustment
            {
                Reason = request.Reason,
                AdjustedBy = adjustedBy,
                AdjustedAt = DateTimeOffset.UtcNow,
                PreviousToCustodianId = allocation.ToCustodianId,
                PreviousReceivingAgentCode = allocation.ReceivingAgentCode,
                PreviousLines = [.. allocation.Lines.OrderBy(l => l.Id).Select(l => new AllocationAdjustmentLine
                {
                    TemplateId = l.TemplateId,
                    Quantity = l.Quantity,
                    PackagingUnitId = l.PackagingUnitId,
                    SerialFrom = l.SerialFrom,
                    SerialTo = l.SerialTo
                })]
            });
            allocation.ToCustodianId = request.ToCustodianId;
            allocation.ReceivingAgentCode = request.ReceivingAgentCode;
            allocation.Lines = [.. request.Lines.Select(l => l.ToLine())];
            var templates = await AllocationRules.CheckAsync(allocation, db, bus, alreadyAllocated, ct);

            // Serials kept by the adjustment are only available again once the old lines are released.
            var stock = new CustodyStock(db);
            var voucher = StockVoucher.Of(allocation);
            await stock.ReleaseAsync(voucher, allocation.FromCustodianId, reservedLines, ct);
            await stock.ReserveAsync(voucher, allocation.ToStockLines(), templates, ct);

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

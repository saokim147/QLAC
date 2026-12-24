using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record AllocationLineInput(
    long TemplateId,
    int Quantity,
    long PackagingUnitId,
    string? SerialFrom = null,
    string? SerialTo = null)
{
    internal AllocationLine ToLine() => new()
    {
        TemplateId = TemplateId,
        Quantity = Quantity,
        PackagingUnitId = PackagingUnitId,
        SerialFrom = SerialFrom,
        SerialTo = SerialTo
    };
}

public sealed record CreateAllocationRequest(
    string Code,
    long FromCustodianId,
    long ToCustodianId,
    DateOnly AllocatedOn,
    string? RecordedBy,
    IReadOnlyList<AllocationLineInput> Lines,
    string? ReceivingAgentCode = null,
    long? AllocationRequestId = null)
{
    internal Allocation ToAllocation() => new()
    {
        Code = Code,
        FromCustodianId = FromCustodianId,
        ToCustodianId = ToCustodianId,
        AllocationRequestId = AllocationRequestId,
        ReceivingAgentCode = ReceivingAgentCode,
        AllocatedOn = AllocatedOn,
        Status = "PENDING_CONFIRMATION",
        RecordedBy = RecordedBy ?? string.Empty,
        Lines = [.. Lines.Select(l => l.ToLine())]
    };
}

public sealed class AllocationLineInputValidator : AbstractValidator<AllocationLineInput>
{
    public AllocationLineInputValidator()
    {
        RuleFor(x => x.TemplateId).GreaterThan(0);
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.PackagingUnitId).GreaterThan(0);
        RuleFor(x => x)
            .Must(x => (x.SerialFrom is null) == (x.SerialTo is null))
            .WithName(nameof(AllocationLineInput.SerialFrom))
            .WithMessage("Provide both SerialFrom and SerialTo or omit both.");
    }
}

public sealed class CreateAllocationValidator : AbstractValidator<CreateAllocationRequest>
{
    public CreateAllocationValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.FromCustodianId).GreaterThan(0);
        RuleFor(x => x.ToCustodianId)
            .GreaterThan(0)
            .NotEqual(x => x.FromCustodianId)
            .WithMessage("Recipient custodian must differ from sender custodian.");
        RuleFor(x => x.AllocatedOn).NotEmpty();
        RuleFor(x => x.Lines).NotEmpty();
        RuleForEach(x => x.Lines).SetValidator(new AllocationLineInputValidator());
    }
}

public static class CreateAllocationHandler
{
    public static async Task<long> Handle(
        CreateAllocationRequest command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(command);
        var actor = actorAccessor.Current;
        if (!actor.CanOperateCustody)
        {
            throw new ForbiddenAccessException("Custody operator permission is required.");
        }

        if (!actor.CanAccessCustodian(command.FromCustodianId))
        {
            throw new ForbiddenAccessException("You can only allocate stock from your assigned custodian.");
        }

        var allocation = command.ToAllocation();
        allocation.RecordedBy = actor.RequireUsername();

        if (allocation.FromCustodianId == allocation.ToCustodianId)
        {
            throw VoucherLineRules.Invalid(nameof(allocation.ToCustodianId), "Recipient custodian must differ from sender custodian.");
        }

        if (allocation.Lines.Count == 0)
        {
            throw VoucherLineRules.Invalid(nameof(allocation.Lines), "At least one allocation line is required.");
        }

        var templates = await AllocationRules.CheckAsync(
            allocation, db, bus, alreadyAllocated: new HashSet<long>(), ct);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            if (await db.Allocations.AnyAsync(a => a.Code == allocation.Code, ct))
            {
                throw new CustodyConflictException($"Allocation code '{allocation.Code}' is already in use.");
            }

            if (allocation.AllocationRequestId is { } requestId)
            {
                var request = await AllocationRequestRules.LoadLockedAsync(db, requestId, ct)
                    ?? throw VoucherLineRules.Invalid(nameof(allocation.AllocationRequestId), "Unknown allocation request.");
                AllocationRequestRules.Close(request, AllocationRequestStatus.Allocated, allocation.RecordedBy);
                AllocationRequestRules.EnsureAnsweredBy(request, allocation);
            }

            allocation.Status = "PENDING_CONFIRMATION";
            allocation.ConfirmedBy = null;
            allocation.ConfirmedAt = null;
            db.Allocations.Add(allocation);
            await new CustodyStock(db).ReserveAsync(
                StockVoucher.Of(allocation), allocation.ToStockLines(), templates, ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return allocation.Id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }
}

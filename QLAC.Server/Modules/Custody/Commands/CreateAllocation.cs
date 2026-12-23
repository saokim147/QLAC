using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record AllocationLineInput(
    long TemplateId,
    int Quantity,
    long PackagingUnitId,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record CreateAllocationRequest(
    string Code,
    long FromCustodianId,
    long ToCustodianId,
    DateOnly AllocatedOn,
    string? RecordedBy,
    IReadOnlyList<AllocationLineInput> Lines,
    string? ReceivingAgentCode = null)
{
    internal Allocation ToAllocation() => new()
    {
        Code = Code,
        FromCustodianId = FromCustodianId,
        ToCustodianId = ToCustodianId,
        ReceivingAgentCode = ReceivingAgentCode,
        AllocatedOn = AllocatedOn,
        Status = "PENDING_CONFIRMATION",
        RecordedBy = RecordedBy ?? string.Empty,
        Lines = [.. Lines.Select(l => new AllocationLine
        {
            TemplateId = l.TemplateId,
            Quantity = l.Quantity,
            PackagingUnitId = l.PackagingUnitId,
            SerialFrom = l.SerialFrom,
            SerialTo = l.SerialTo
        })]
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

        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        if (!hierarchy.Contains(allocation.FromCustodianId))
        {
            throw VoucherLineRules.Invalid(nameof(allocation.FromCustodianId), "Unknown custodian.");
        }

        if (!hierarchy.Contains(allocation.ToCustodianId))
        {
            throw VoucherLineRules.Invalid(nameof(allocation.ToCustodianId), "Unknown custodian.");
        }

        if (!hierarchy.IsDirectSuperior(allocation.FromCustodianId, allocation.ToCustodianId))
        {
            throw new CustodyConflictException("Stock can only be allocated to a direct subordinate.");
        }

        var templates = new Dictionary<long, CatalogTemplateSnapshot>();

        foreach (var (index, line) in allocation.Lines.Index())
        {
            if (line.Quantity <= 0)
            {
                throw VoucherLineRules.Invalid(nameof(line.Quantity), "Quantity must be greater than zero.");
            }

            if (!await bus.InvokeAsync<bool>(new CheckPackagingUnitExists(line.PackagingUnitId), ct))
            {
                throw VoucherLineRules.Invalid(nameof(line.PackagingUnitId), "Unknown packaging unit.");
            }

            var snapshot = await bus.InvokeAsync<CatalogTemplateSnapshot?>(new GetTemplateSnapshot(line.TemplateId), ct)
                ?? throw VoucherLineRules.Invalid(nameof(line.TemplateId), "Unknown template.");
            var template = snapshot.Template;
            templates[line.TemplateId] = snapshot;

            if (template.Status != "ACTIVE")
            {
                throw new CustodyConflictException("Stock of a retired template cannot be allocated.");
            }

            if (template.OwnershipScope == "BRANCH_LOCKED" &&
                !hierarchy.IsWithin(allocation.ToCustodianId, template.OwnerUnitId))
            {
                throw new CustodyConflictException(
                    $"Line {index + 1}: branch-locked stock can only go to its owner unit and the units below it.");
            }

            if (VoucherLineRules.IsSerialized(template))
            {
                var schema = snapshot.SerialSchema
                    ?? throw new InvalidOperationException($"Serialized template {template.Id} is missing its serial schema.");

                var (seqFrom, seqTo, count) = VoucherLineRules.ParseValidatedRange(
                    line.SerialFrom, line.SerialTo, line.Quantity, schema);
                line.SeqFrom = seqFrom;
                line.SeqTo = seqTo;
                line.SerialCount = count;
                line.SerialFrom = SerialNumberCodec.Format(seqFrom, schema);
                line.SerialTo = SerialNumberCodec.Format(seqTo, schema);
            }
            else
            {
                if (line.SerialFrom is not null || line.SerialTo is not null)
                {
                    throw VoucherLineRules.Invalid(nameof(line.SerialFrom), "Unserialized templates must not include a serial range.");
                }

                if (line.PackagingUnitId != template.ManagementUnitId)
                {
                    throw VoucherLineRules.Invalid(nameof(line.PackagingUnitId), "Quantity-tracked items must use the template's management unit.");
                }

                line.SeqFrom = null;
                line.SeqTo = null;
                line.SerialCount = null;
            }
        }

        VoucherLineRules.EnsureNoInternalSerialOverlaps(
            allocation.Lines.Where(l => l.SeqFrom is not null).Select(l => (l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value)),
            "Allocation contains overlapping serial ranges.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            if (await db.Allocations.AnyAsync(a => a.Code == allocation.Code, ct))
            {
                throw new CustodyConflictException($"Allocation code '{allocation.Code}' is already in use.");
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

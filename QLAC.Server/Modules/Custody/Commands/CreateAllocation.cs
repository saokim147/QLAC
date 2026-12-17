using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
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
            throw CustodyStockLedger.Invalid(nameof(allocation.ToCustodianId), "Recipient custodian must differ from sender custodian.");
        }

        if (allocation.Lines.Count == 0)
        {
            throw CustodyStockLedger.Invalid(nameof(allocation.Lines), "At least one allocation line is required.");
        }

        var schemas = new Dictionary<long, SerialSchema>();
        var templates = new Dictionary<long, PublicationTemplate>();

        foreach (var line in allocation.Lines)
        {
            if (line.Quantity <= 0)
            {
                throw CustodyStockLedger.Invalid(nameof(line.Quantity), "Quantity must be greater than zero.");
            }

            if (!await bus.InvokeAsync<bool>(new CheckPackagingUnitExists(line.PackagingUnitId), ct))
            {
                throw CustodyStockLedger.Invalid(nameof(line.PackagingUnitId), "Unknown packaging unit.");
            }

            var snapshot = await bus.InvokeAsync<CatalogTemplateSnapshot?>(new GetTemplateSnapshot(line.TemplateId), ct)
                ?? throw CustodyStockLedger.Invalid(nameof(line.TemplateId), "Unknown template.");
            var template = snapshot.Template;
            templates[line.TemplateId] = template;

            if (template.Status != "ACTIVE")
            {
                throw new CustodyConflictException("Stock of a retired template cannot be allocated.");
            }

            if (CustodyStockLedger.IsSerialized(template))
            {
                var schema = snapshot.SerialSchema
                    ?? throw new InvalidOperationException($"Serialized template {template.Id} is missing its serial schema.");
                schemas[line.TemplateId] = schema;

                var (seqFrom, seqTo, count) = CustodyStockLedger.ParseValidatedRange(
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
                    throw CustodyStockLedger.Invalid(nameof(line.SerialFrom), "Unserialized templates must not include a serial range.");
                }

                if (line.PackagingUnitId != template.ManagementUnitId)
                {
                    throw CustodyStockLedger.Invalid(nameof(line.PackagingUnitId), "Quantity-tracked items must use the template's management unit.");
                }

                line.SeqFrom = null;
                line.SeqTo = null;
                line.SerialCount = null;
            }
        }

        CustodyStockLedger.EnsureNoInternalSerialOverlaps(
            allocation.Lines.Where(l => l.SeqFrom is not null).Select(l => (l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value)),
            "Allocation contains overlapping serial ranges.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            if (await db.Allocations.AnyAsync(a => a.Code == allocation.Code, ct))
            {
                throw new CustodyConflictException($"Allocation code '{allocation.Code}' is already in use.");
            }

            var holdingsByTemplate = new Dictionary<long, List<SerialHolding>>();
            var balancesByTemplate = new Dictionary<long, QuantityBalance>();
            var lockedRanges = new List<(long TemplateId, long ReqFrom, long ReqTo)>();

            foreach (var line in allocation.Lines)
            {
                if (line.SeqFrom is { } reqFrom && line.SeqTo is { } reqTo)
                {
                    if (!holdingsByTemplate.TryGetValue(line.TemplateId, out var holdings))
                    {
                        holdings = await db.SerialHoldings
                            .Where(h => h.TemplateId == line.TemplateId &&
                                h.CustodianId == allocation.FromCustodianId &&
                                h.Status == "AVAILABLE")
                            .OrderBy(h => h.SeqFrom)
                            .ToListAsync(ct);
                        holdingsByTemplate[line.TemplateId] = holdings;
                    }

                    var source = holdings.SingleOrDefault(h => h.SeqFrom <= reqFrom && reqTo <= h.SeqTo)
                        ?? throw new CustodyConflictException("Requested serial range is not available in the sender's stock.");

                    var schema = schemas[line.TemplateId];
                    var origFrom = source.SeqFrom;
                    var origTo = source.SeqTo;

                    holdings.Remove(source);
                    db.SerialHoldings.Remove(source);

                    if (origFrom < reqFrom)
                    {
                        var left = CustodyStockLedger.CreateHolding(
                            line.TemplateId, allocation.FromCustodianId, origFrom, reqFrom - 1, schema, "AVAILABLE", null);
                        db.SerialHoldings.Add(left);
                        holdings.Add(left);
                    }

                    if (reqTo < origTo)
                    {
                        var right = CustodyStockLedger.CreateHolding(
                            line.TemplateId, allocation.FromCustodianId, reqTo + 1, origTo, schema, "AVAILABLE", null);
                        db.SerialHoldings.Add(right);
                        holdings.Add(right);
                    }

                    lockedRanges.Add((line.TemplateId, reqFrom, reqTo));
                }
                else
                {
                    if (!balancesByTemplate.TryGetValue(line.TemplateId, out var balance))
                    {
                        balance = await db.QuantityBalances.SingleOrDefaultAsync(
                            b => b.TemplateId == line.TemplateId && b.CustodianId == allocation.FromCustodianId, ct)
                            ?? throw new CustodyConflictException("Insufficient available stock quantity for allocation.");
                        balancesByTemplate[line.TemplateId] = balance;
                    }

                    if (balance.AvailableQuantity < line.Quantity)
                    {
                        throw new CustodyConflictException("Insufficient available stock quantity for allocation.");
                    }

                    balance.AvailableQuantity -= line.Quantity;
                    balance.InTransitQuantity += line.Quantity;
                }
            }

            allocation.Status = "PENDING_CONFIRMATION";
            allocation.ConfirmedBy = null;
            allocation.ConfirmedAt = null;
            db.Allocations.Add(allocation);
            await db.SaveChangesAsync(ct);

            foreach (var (templateId, reqFrom, reqTo) in lockedRanges)
            {
                db.SerialHoldings.Add(CustodyStockLedger.CreateHolding(
                    templateId,
                    allocation.FromCustodianId,
                    reqFrom,
                    reqTo,
                    schemas[templateId],
                    "IN_TRANSIT",
                    allocation.Id));
            }

            if (lockedRanges.Count > 0)
            {
                await db.SaveChangesAsync(ct);
            }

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

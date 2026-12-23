using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record StockReceiptLineInput(
    long TemplateId,
    int Quantity,
    long PackagingUnitId,
    decimal UnitPrice,
    long? PrintBatchId = null,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record RecordStockReceiptRequest(
    string Code,
    long ReceivingCustodianId,
    DateOnly ReceivedOn,
    string? RecordedBy,
    IReadOnlyList<StockReceiptLineInput> Lines,
    string? AttachmentRef = null)
{
    internal StockReceipt ToReceipt() => new()
    {
        Code = Code,
        ReceivingCustodianId = ReceivingCustodianId,
        ReceivedOn = ReceivedOn,
        RecordedBy = RecordedBy ?? string.Empty,
        AttachmentRef = AttachmentRef,
        Lines = [.. Lines.Select(l => new StockReceiptLine
        {
            TemplateId = l.TemplateId,
            Quantity = l.Quantity,
            PackagingUnitId = l.PackagingUnitId,
            UnitPrice = l.UnitPrice,
            PrintBatchId = l.PrintBatchId,
            SerialFrom = l.SerialFrom,
            SerialTo = l.SerialTo
        })]
    };
}

public sealed class StockReceiptLineInputValidator : AbstractValidator<StockReceiptLineInput>
{
    public StockReceiptLineInputValidator()
    {
        RuleFor(x => x.TemplateId).GreaterThan(0);
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.PackagingUnitId).GreaterThan(0);
        RuleFor(x => x.UnitPrice).GreaterThanOrEqualTo(0);
        RuleFor(x => x.PrintBatchId).GreaterThan(0).When(x => x.PrintBatchId is not null);
        RuleFor(x => x)
            .Must(x => (x.SerialFrom is null) == (x.SerialTo is null))
            .WithName(nameof(StockReceiptLineInput.SerialFrom))
            .WithMessage("Provide both SerialFrom and SerialTo or omit both.");
    }
}

public sealed class RecordStockReceiptValidator : AbstractValidator<RecordStockReceiptRequest>
{
    public RecordStockReceiptValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.ReceivingCustodianId).GreaterThan(0);
        RuleFor(x => x.ReceivedOn).NotEmpty();
        RuleFor(x => x.Lines).NotEmpty();
        RuleForEach(x => x.Lines).SetValidator(new StockReceiptLineInputValidator());
    }
}

public static class RecordStockReceiptHandler
{
    public static async Task<long> Handle(
        RecordStockReceiptRequest command,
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

        // if (!actor.CanAccessCustodian(command.ReceivingCustodianId))
        // {
        //     throw new ForbiddenAccessException("You can only record stock receipts for your assigned custodian.");
        // }

        var receipt = command.ToReceipt();
        receipt.RecordedBy = actor.RequireUsername();

        if (receipt.Lines.Count == 0)
        {
            throw CustodyStockLedger.Invalid(nameof(receipt.Lines), "At least one stock receipt line is required.");
        }

        var schemas = new Dictionary<long, SerialSchema>();
        var templates = new Dictionary<long, PublicationTemplate>();
        var batchQuantities = new Dictionary<long, int>();

        foreach (var line in receipt.Lines)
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
                throw new CustodyConflictException("Stock cannot be received for a retired template.");
            }

            if (template.OwnershipScope == "BRANCH_LOCKED" && template.OwnerUnitId != receipt.ReceivingCustodianId)
            {
                throw new CustodyConflictException("Branch-locked template stock can only be received by its owner unit.");
            }

            PrintBatch? batch = null;
            if (line.PrintBatchId is { } batchId)
            {
                batch = await bus.InvokeAsync<PrintBatch?>(new GetPrintBatch(batchId), ct)
                    ?? throw CustodyStockLedger.Invalid(nameof(line.PrintBatchId), "Unknown print batch.");
                if (batch.TemplateId != line.TemplateId)
                {
                    throw new CustodyConflictException("Print batch belongs to a different template.");
                }

                batchQuantities[batchId] = batch.Quantity;
            }

            if (CustodyStockLedger.IsSerialized(template))
            {
                var schema = snapshot.SerialSchema
                    ?? throw new InvalidOperationException($"Serialized template {template.Id} is missing its serial schema.");
                schemas[line.TemplateId] = schema;

                var (seqFrom, seqTo, count) = CustodyStockLedger.ParseValidatedRange(
                    line.SerialFrom, line.SerialTo, line.Quantity, schema);
                if (batch is not null)
                {
                    if (!SerialNumberCodec.TryParseSequence(batch.SerialFrom, schema, out var batchFrom) ||
                        !SerialNumberCodec.TryParseSequence(batch.SerialTo, schema, out var batchTo) ||
                        seqFrom < batchFrom ||
                        seqTo > batchTo)
                    {
                        throw new CustodyConflictException("Receipt serial range falls outside the print batch serial range.");
                    }
                }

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
            receipt.Lines.Where(l => l.SeqFrom is not null).Select(l => (l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value)),
            "Receipt contains overlapping serial ranges.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            if (await db.StockReceipts.AnyAsync(r => r.Code == receipt.Code, ct))
            {
                throw new CustodyConflictException($"Stock receipt code '{receipt.Code}' is already in use.");
            }

            foreach (var line in receipt.Lines)
            {
                if (line.SeqFrom is { } seqFrom && line.SeqTo is { } seqTo)
                {
                    // Refuses early; the database constraint (ReceiptSerialsKey) also stops concurrent receipts.
                    var overlaps = await db.StockReceiptLines.AnyAsync(x =>
                        x.TemplateId == line.TemplateId &&
                        x.SeqFrom != null &&
                        x.SeqTo != null &&
                        x.SeqFrom <= seqTo &&
                        x.SeqTo >= seqFrom, ct);
                    if (overlaps)
                    {
                        throw new CustodyConflictException(CustodyConflictException.SerialsAlreadyReceived);
                    }
                }
                else if (line.PrintBatchId is { } batchId)
                {
                    var alreadyReceived = await db.StockReceiptLines
                        .Where(x => x.PrintBatchId == batchId)
                        .SumAsync(x => (int?)x.Quantity, ct) ?? 0;
                    var requestedInReceipt = receipt.Lines
                        .Where(x => x.PrintBatchId == batchId)
                        .Sum(x => x.Quantity);
                    if (alreadyReceived + requestedInReceipt > batchQuantities[batchId])
                    {
                        throw new CustodyConflictException("Received quantity exceeds the print batch quantity.");
                    }
                }
            }

            db.StockReceipts.Add(receipt);

            var balances = new Dictionary<long, QuantityBalance>();
            foreach (var line in receipt.Lines)
            {
                if (line.SeqFrom is { } seqFrom && line.SeqTo is { } seqTo)
                {
                    await CustodyStockLedger.AddAndMergeAvailableRangeAsync(
                        db,
                        line.TemplateId,
                        receipt.ReceivingCustodianId,
                        seqFrom,
                        seqTo,
                        schemas[line.TemplateId],
                        ct);
                }
                else
                {
                    var balance = await CustodyStockLedger.GetOrCreateBalanceAsync(
                        db,
                        balances,
                        line.TemplateId,
                        receipt.ReceivingCustodianId,
                        templates[line.TemplateId].ManagementUnitId,
                        ct);
                    balance.AvailableQuantity += line.Quantity;
                }
            }

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return receipt.Id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }
}

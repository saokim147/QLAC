using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Quantity is required for quantity-tracked templates and counted from the range for serialized ones.</summary>
public sealed record RecallReturnLineInput(
    long TemplateId,
    int? Quantity = null,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record ReturnRecallRequest(
    long ActingCustodianId,
    DateOnly ReturnedOn,
    IReadOnlyList<RecallReturnLineInput> Lines,
    string? ScheduleRef = null,
    string? ShortfallReason = null);

public sealed record ReturnRecall(long RecallId, ReturnRecallRequest Request);

public sealed class ReturnRecallValidator : AbstractValidator<ReturnRecall>
{
    public ReturnRecallValidator()
    {
        RuleFor(x => x.Request.ActingCustodianId).GreaterThan(0).OverridePropertyName("ActingCustodianId");
        RuleFor(x => x.Request.ReturnedOn).NotEmpty().OverridePropertyName("ReturnedOn");
        RuleFor(x => x.Request.Lines).NotEmpty().OverridePropertyName("Lines");
        RuleForEach(x => x.Request.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.TemplateId).GreaterThan(0);
            line.RuleFor(x => x.Quantity).GreaterThan(0).When(x => x.Quantity is not null);
        }).OverridePropertyName("Lines");
    }
}

public static class ReturnRecallHandler
{
    public static async Task<bool> Handle(
        ReturnRecall command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var returnedBy = RecallRules.RequireOperator(actorAccessor.Current);
        var request = command.Request;

        try
        {
            var recall = await RecallRules.LoadAsync(db, command.RecallId, ct);
            if (recall is null)
            {
                return false;
            }

            RecallRules.EnsureSubordinate(recall, request.ActingCustodianId);
            RecallRules.EnsureStatus(recall, RecallStatus.Requested);

            var lines = new List<RecallReturnLine>();
            foreach (var group in request.Lines.Select((line, index) => (line, index)).GroupBy(x => x.line.TemplateId))
            {
                await TakeStockAsync(db, bus, recall, [.. group], lines, ct);
            }

            var isShort = recall.Lines.Any(requested =>
                lines.Where(l => l.TemplateId == requested.TemplateId).Sum(l => (long)l.Quantity) < requested.Quantity);
            if (isShort && string.IsNullOrWhiteSpace(request.ShortfallReason))
            {
                throw CustodyStockLedger.Invalid(
                    nameof(request.ShortfallReason), "Give a reason when returning less than requested.");
            }

            recall.Returns.Add(new RecallReturn
            {
                ReturnedOn = request.ReturnedOn,
                ScheduleRef = request.ScheduleRef,
                ShortfallReason = isShort ? request.ShortfallReason : null,
                ReturnedBy = returnedBy,
                ReturnedAt = DateTimeOffset.UtcNow,
                Lines = lines
            });
            recall.Status = RecallStatus.Returned;
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    /// <summary>Checks all return lines of one template and puts their stock in transit under the recall.</summary>
    private static async Task TakeStockAsync(
        CustodyDbContext db,
        IMessageBus bus,
        Recall recall,
        (RecallReturnLineInput Line, int Index)[] inputs,
        List<RecallReturnLine> returned,
        CancellationToken ct)
    {
        var templateId = inputs[0].Line.TemplateId;
        var firstField = $"Lines[{inputs[0].Index}]";
        var requested = recall.Lines.SingleOrDefault(l => l.TemplateId == templateId)
            ?? throw CustodyStockLedger.Invalid($"{firstField}.TemplateId", "This template was not requested by the recall.");
        var snapshot = await RecallRules.GetTemplateAsync(bus, templateId, $"{firstField}.TemplateId", ct);
        var serialized = CustodyStockLedger.IsSerialized(snapshot.Template);

        var parsed = inputs.Select(x => (x.Index, Line: serialized
            ? ParseSerialLine(x.Line, x.Index, snapshot.SerialSchema!)
            : ParseQuantityLine(x.Line, x.Index))).ToArray();

        CustodyStockLedger.EnsureNoInternalSerialOverlaps(
            parsed.Where(x => x.Line.SeqFrom is not null).Select(x => (templateId, x.Line.SeqFrom!.Value, x.Line.SeqTo!.Value)),
            "The return contains overlapping serial ranges.");

        var total = parsed.Sum(x => (long)x.Line.Quantity);
        if (total > requested.Quantity)
        {
            throw new CustodyConflictException(
                $"Line {inputs[0].Index + 1}: returning {total} of a template, but only {requested.Quantity} were requested.");
        }

        if (serialized)
        {
            var schema = snapshot.SerialSchema!;
            var available = await db.SerialHoldings
                .Where(h => h.TemplateId == templateId &&
                    h.CustodianId == recall.SubordinateCustodianId &&
                    h.Status == "AVAILABLE")
                .ToListAsync(ct);
            foreach (var (index, line) in parsed)
            {
                if (!CustodyStockLedger.TryTakeAvailableRange(db, available, line.SeqFrom!.Value, line.SeqTo!.Value, schema))
                {
                    throw new CustodyConflictException(
                        $"Line {index + 1}: serials {line.SerialFrom} to {line.SerialTo} are not all available in the subordinate's stock.");
                }

                var locked = CustodyStockLedger.CreateHolding(
                    templateId, recall.SubordinateCustodianId, line.SeqFrom.Value, line.SeqTo.Value, schema, "IN_TRANSIT", null);
                locked.LockedByRecallId = recall.Id;
                db.SerialHoldings.Add(locked);
            }
        }
        else
        {
            var balance = await db.QuantityBalances.SingleOrDefaultAsync(
                b => b.TemplateId == templateId && b.CustodianId == recall.SubordinateCustodianId, ct);
            if (balance is null || balance.AvailableQuantity < total)
            {
                throw new CustodyConflictException(
                    $"Line {inputs[0].Index + 1}: the subordinate has only {balance?.AvailableQuantity ?? 0} available.");
            }

            balance.AvailableQuantity -= (int)total;
            balance.InTransitQuantity += (int)total;
        }

        returned.AddRange(parsed.Select(x => x.Line));
    }

    private static RecallReturnLine ParseSerialLine(
        RecallReturnLineInput input, int index, Catalog.Data.SerialSchema schema)
    {
        var (seqFrom, seqTo, count) = CustodyStockLedger.ParseValidatedRange(
            input.SerialFrom, input.SerialTo, 1, schema, $"Lines[{index}].");
        if (input.Quantity is { } quantity && quantity != count)
        {
            throw CustodyStockLedger.Invalid($"Lines[{index}].Quantity", $"The serial range holds {count} serials.");
        }

        return new RecallReturnLine
        {
            TemplateId = input.TemplateId,
            Quantity = count,
            SeqFrom = seqFrom,
            SeqTo = seqTo,
            SerialFrom = input.SerialFrom,
            SerialTo = input.SerialTo
        };
    }

    private static RecallReturnLine ParseQuantityLine(RecallReturnLineInput input, int index)
    {
        if (input.SerialFrom is not null || input.SerialTo is not null)
        {
            throw CustodyStockLedger.Invalid(
                $"Lines[{index}].SerialFrom", "Unserialized templates must not include a serial range.");
        }

        return new RecallReturnLine
        {
            TemplateId = input.TemplateId,
            Quantity = input.Quantity
                ?? throw CustodyStockLedger.Invalid($"Lines[{index}].Quantity", "Enter the returned quantity.")
        };
    }
}

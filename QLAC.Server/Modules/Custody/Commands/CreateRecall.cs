using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Quantity counts serials for serialized templates and management units otherwise.</summary>
public sealed record RecallLineInput(long TemplateId, int Quantity);

public sealed record CreateRecallRequest(
    string Code,
    long SuperiorCustodianId,
    long SubordinateCustodianId,
    DateOnly RequestedOn,
    string Reason,
    IReadOnlyList<RecallLineInput> Lines,
    DateOnly? DueOn = null);

public sealed class CreateRecallValidator : AbstractValidator<CreateRecallRequest>
{
    public CreateRecallValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.SuperiorCustodianId).GreaterThan(0);
        RuleFor(x => x.SubordinateCustodianId).GreaterThan(0);
        RuleFor(x => x.RequestedOn).NotEmpty();
        RuleFor(x => x.Reason).NotEmpty();
        RuleFor(x => x.DueOn)
            .GreaterThanOrEqualTo(x => x.RequestedOn)
            .When(x => x.DueOn is not null)
            .WithMessage("The due date cannot be before the request date.");
        RuleFor(x => x.Lines).NotEmpty();
        RuleFor(x => x.Lines)
            .Must(lines => lines.Select(l => l.TemplateId).Distinct().Count() == lines.Count)
            .When(x => x.Lines is not null)
            .WithMessage("Use one line per template.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.TemplateId).GreaterThan(0);
            line.RuleFor(x => x.Quantity).GreaterThan(0);
        });
    }
}

public static class CreateRecallHandler
{
    public static async Task<long> Handle(
        CreateRecallRequest command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var requestedBy = RecallRules.RequireOperator(actorAccessor.Current);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            // The row lock makes recalls of one subordinate queue up, so two cannot claim the same stock.
            var subordinate = (await db.Custodians
                    .FromSql($"SELECT * FROM custodian WHERE id = {command.SubordinateCustodianId} FOR UPDATE")
                    .AsNoTracking()
                    .ToListAsync(ct))
                .SingleOrDefault()
                ?? throw CustodyStockLedger.Invalid(nameof(command.SubordinateCustodianId), "Unknown custodian.");
            if (subordinate.ParentId != command.SuperiorCustodianId)
            {
                throw new CustodyConflictException("Only the direct superior can recall stock from this custodian.");
            }

            if (await db.Recalls.AnyAsync(r => r.Code == command.Code, ct))
            {
                throw new CustodyConflictException($"Recall code '{command.Code}' is already in use.");
            }

            var parents = await db.Custodians.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.ParentId, ct);
            for (var i = 0; i < command.Lines.Count; i++)
            {
                var line = command.Lines[i];
                var template = (await RecallRules.GetTemplateAsync(bus, line.TemplateId, $"Lines[{i}].TemplateId", ct)).Template;

                if (template.OwnershipScope == "BRANCH_LOCKED" &&
                    !IsWithin(command.SuperiorCustodianId, template.OwnerUnitId, parents))
                {
                    throw new CustodyConflictException(
                        $"Line {i + 1}: branch-locked stock cannot be recalled above its owner unit.");
                }

                var available = CustodyStockLedger.IsSerialized(template)
                    ? await db.SerialHoldings
                        .Where(h => h.TemplateId == line.TemplateId &&
                            h.CustodianId == command.SubordinateCustodianId &&
                            h.Status == "AVAILABLE")
                        .SumAsync(h => h.SeqTo - h.SeqFrom + 1, ct)
                    : await db.QuantityBalances
                        .Where(b => b.TemplateId == line.TemplateId && b.CustodianId == command.SubordinateCustodianId)
                        .SumAsync(b => (long)b.AvailableQuantity, ct);
                var alreadyRequested = await db.Recalls
                    .Where(r => r.SubordinateCustodianId == command.SubordinateCustodianId &&
                        r.Status == RecallStatus.Requested)
                    .SelectMany(r => r.Lines)
                    .Where(l => l.TemplateId == line.TemplateId)
                    .SumAsync(l => (long)l.Quantity, ct);
                if (line.Quantity > available - alreadyRequested)
                {
                    throw new CustodyConflictException(
                        $"Line {i + 1}: requested {line.Quantity}, but the subordinate has {available} available " +
                        $"and {alreadyRequested} already requested by open recalls.");
                }
            }

            var recall = new Recall
            {
                Code = command.Code,
                SuperiorCustodianId = command.SuperiorCustodianId,
                SubordinateCustodianId = command.SubordinateCustodianId,
                RequestedOn = command.RequestedOn,
                DueOn = command.DueOn,
                Reason = command.Reason,
                Status = RecallStatus.Requested,
                RequestedBy = requestedBy,
                RequestedAt = DateTimeOffset.UtcNow,
                Lines = [.. command.Lines.Select(l => new RecallLine { TemplateId = l.TemplateId, Quantity = l.Quantity })]
            };
            db.Recalls.Add(recall);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return recall.Id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    private static bool IsWithin(long custodianId, long? ownerId, Dictionary<long, long?> parents)
    {
        for (long? current = custodianId; current is { } id; current = parents.GetValueOrDefault(id))
        {
            if (id == ownerId)
            {
                return true;
            }
        }

        return false;
    }
}

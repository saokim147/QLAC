using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record TemporaryDeclarationLineInput(
    long TemplateId,
    int? Quantity = null,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record RecordTemporaryDeclarationRequest(
    long DeclaringCustodianId,
    long HolderCustodianId,
    DateTimeOffset IssuedAt,
    string Source,
    IReadOnlyList<TemporaryDeclarationLineInput> Lines,
    long? RetailAgentId = null);

public sealed class RecordTemporaryDeclarationValidator : AbstractValidator<RecordTemporaryDeclarationRequest>
{
    private static readonly TimeSpan AllowedClockDrift = TimeSpan.FromMinutes(5);

    public RecordTemporaryDeclarationValidator()
    {
        RuleFor(x => x.DeclaringCustodianId).GreaterThan(0);
        RuleFor(x => x.HolderCustodianId).GreaterThan(0);
        RuleFor(x => x.RetailAgentId).GreaterThan(0).When(x => x.RetailAgentId is not null);
        RuleFor(x => x.IssuedAt).NotEmpty();
        RuleFor(x => x.IssuedAt)
            .Must(issuedAt => issuedAt <= DateTimeOffset.UtcNow + AllowedClockDrift)
            .WithMessage("The issue time cannot be in the future.");
        RuleFor(x => x.Source)
            .Must(source => IssuanceSource.Temporary.Contains(source))
            .WithMessage("Source must be PHONE, FAX or QUICK_REPORT.");
        RuleFor(x => x.Lines).NotEmpty();
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.TemplateId).GreaterThan(0);
            line.RuleFor(x => x.Quantity).GreaterThan(0).When(x => x.Quantity is not null);
        });
    }
}

public static class RecordTemporaryDeclarationHandler
{
    public static async Task<long> Handle(
        RecordTemporaryDeclarationRequest command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        var recordedBy = actor.Require(Permissions.SalesDeclare, command.DeclaringCustodianId);
        if (!actor.Can(Permissions.SalesDeclare, command.HolderCustodianId))
        {
            throw new ForbiddenAccessException("You can only declare certificates held by your assigned custodian.");
        }

        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        if (!hierarchy.Contains(command.HolderCustodianId))
        {
            throw VoucherLineRules.Invalid(nameof(command.HolderCustodianId), "Unknown custodian.");
        }

        if (!hierarchy.IsWithin(command.HolderCustodianId, command.DeclaringCustodianId))
        {
            throw new CustodyConflictException("Only the holder or a unit above it can declare its certificates as issued.");
        }

        if (command.RetailAgentId is { } agentId && !await db.RetailAgents.AnyAsync(a => a.Id == agentId, ct))
        {
            throw VoucherLineRules.Invalid(nameof(command.RetailAgentId), "Unknown agent.");
        }

        var templates = new Dictionary<long, CatalogTemplateSnapshot>();
        var lines = new List<TemporaryDeclarationLine>();
        foreach (var (index, input) in command.Lines.Index())
        {
            if (!templates.TryGetValue(input.TemplateId, out var template))
            {
                template = await RecallRules.GetTemplateAsync(bus, input.TemplateId, $"Lines[{index}].TemplateId", ct);
                templates[input.TemplateId] = template;
            }

            var (quantity, seqFrom, seqTo) = VoucherLineRules.ParseCountedLine(
                template, input.Quantity, input.SerialFrom, input.SerialTo, index);
            lines.Add(new TemporaryDeclarationLine
            {
                TemplateId = input.TemplateId,
                Quantity = quantity,
                SeqFrom = seqFrom,
                SeqTo = seqTo,
                SerialFrom = input.SerialFrom,
                SerialTo = input.SerialTo
            });
        }

        VoucherLineRules.EnsureNoInternalSerialOverlaps(
            lines.Where(l => l.SeqFrom is not null).Select(l => (l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value)),
            "The declaration contains overlapping serial ranges.");

        var declaration = new TemporaryDeclaration
        {
            HolderCustodianId = command.HolderCustodianId,
            DeclaringCustodianId = command.DeclaringCustodianId,
            RetailAgentId = command.RetailAgentId,
            IssuedAt = command.IssuedAt.ToUniversalTime(),
            Source = command.Source,
            Status = TemporaryDeclarationStatus.Recorded,
            RecordedBy = recordedBy,
            RecordedAt = DateTimeOffset.UtcNow,
            Lines = lines
        };
        try
        {
            db.TemporaryDeclarations.Add(declaration);
            await new CustodyStock(db).ReserveAsync(
                StockVoucher.Of(declaration), declaration.ToStockLines(), templates, ct);
            await EnsureHeldSinceIssueDayAsync(db, declaration, ct);
            await db.SaveChangesAsync(ct);
            return declaration.Id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    private static async Task EnsureHeldSinceIssueDayAsync(
        CustodyDbContext db, TemporaryDeclaration declaration, CancellationToken ct)
    {
        var issueDay = VietnamTime.DayOf(declaration.IssuedAt);
        var movements = new StockMovements(db);
        foreach (var lines in declaration.Lines.Index().GroupBy(l => l.Item.TemplateId))
        {
            var declared = lines.Sum(l => (long)l.Item.Quantity);
            var held = await movements.GetLowestBalanceSinceAsync(
                declaration.HolderCustodianId, lines.Key, issueDay, ct);
            if (declared > held)
            {
                throw new CustodyConflictException(
                    $"Line {lines.First().Index + 1}: {declared} declared as sold on {issueDay:dd/MM/yyyy}, " +
                    $"but the stock records since that day only cover {Math.Max(held, 0)}. Check the issue date.");
            }
        }
    }
}

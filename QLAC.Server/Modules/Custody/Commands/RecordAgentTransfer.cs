using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using QLAC.Server.Modules.Custody.Stock;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record AgentTransferLineInput(
    long TemplateId,
    int? Quantity = null,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record RecordAgentTransferRequest(
    string Code,
    string Direction,
    long CustodianId,
    long RetailAgentId,
    DateOnly TransferredOn,
    IReadOnlyList<AgentTransferLineInput> Lines,
    string? Note = null);

public sealed class RecordAgentTransferValidator : AbstractValidator<RecordAgentTransferRequest>
{
    public RecordAgentTransferValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.Direction)
            .Must(direction => AgentTransferDirection.All.Contains(direction))
            .WithMessage("Direction must be TO_AGENT or FROM_AGENT.");
        RuleFor(x => x.CustodianId).GreaterThan(0);
        RuleFor(x => x.RetailAgentId).GreaterThan(0);
        RuleFor(x => x.TransferredOn).NotEmpty();
        RuleFor(x => x.TransferredOn)
            .Must(day => day <= VietnamTime.Today)
            .WithMessage("The transfer date cannot be in the future.");
        RuleFor(x => x.Lines).NotEmpty();
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.TemplateId).GreaterThan(0);
            line.RuleFor(x => x.Quantity).GreaterThan(0).When(x => x.Quantity is not null);
        });
    }
}

public static class RecordAgentTransferHandler
{
    public static async Task<long> Handle(
        RecordAgentTransferRequest command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var recordedBy = actorAccessor.Current.Require(Permissions.AgentStockTransfer, command.CustodianId);
        var isToAgent = command.Direction == AgentTransferDirection.ToAgent;

        var templates = new Dictionary<long, CatalogTemplateSnapshot>();
        var lines = new List<AgentTransferLine>();
        foreach (var (index, input) in command.Lines.Index())
        {
            if (!templates.TryGetValue(input.TemplateId, out var template))
            {
                template = await RecallRules.GetTemplateAsync(bus, input.TemplateId, $"Lines[{index}].TemplateId", ct);
                templates[input.TemplateId] = template;
            }

            if (isToAgent && template.Template.Status != "ACTIVE")
            {
                throw new CustodyConflictException("Stock of a retired template cannot be handed to an agent.");
            }

            var (quantity, seqFrom, seqTo) = VoucherLineRules.ParseCountedLine(
                template, input.Quantity, input.SerialFrom, input.SerialTo, index);
            lines.Add(new AgentTransferLine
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
            "The transfer contains overlapping serial ranges.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var agent = await RetailAgentRules.LoadLockedAsync(db, command.RetailAgentId, ct)
                ?? throw VoucherLineRules.Invalid(nameof(command.RetailAgentId), "Unknown agent.");
            if (isToAgent)
            {
                await EnsureMayReceiveAsync(db, agent, command, ct);
            }

            var code = command.Code.Trim();
            if (await db.AgentTransfers.AnyAsync(t => t.Code == code, ct))
            {
                throw new CustodyConflictException($"Transfer code '{code}' is already in use.");
            }

            var transfer = new AgentTransfer
            {
                Code = code,
                Direction = command.Direction,
                CustodianId = command.CustodianId,
                RetailAgentId = agent.Id,
                TransferredOn = command.TransferredOn,
                Note = string.IsNullOrWhiteSpace(command.Note) ? null : command.Note.Trim(),
                RecordedBy = recordedBy,
                RecordedAt = DateTimeOffset.UtcNow,
                Lines = lines
            };
            db.AgentTransfers.Add(transfer);

            var unit = new StockPlace(command.CustodianId);
            var withAgent = new StockPlace(command.CustodianId, agent.Id);
            var (from, to) = isToAgent ? (unit, withAgent) : (withAgent, unit);
            await new CustodyStock(db).MoveAsync(from, to, transfer.ToStockLines(), templates, ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return transfer.Id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    private static async Task EnsureMayReceiveAsync(
        CustodyDbContext db, RetailAgent agent, RecordAgentTransferRequest command, CancellationToken ct)
    {
        if (agent.ManagingCustodianId != command.CustodianId)
        {
            throw new CustodyConflictException("A unit can only hand certificates to the agents it manages.");
        }

        if (!await db.AgencyContracts
            .Where(c => c.RetailAgentId == agent.Id)
            .AnyAsync(AgencyContractStatus.IsActiveOn(command.TransferredOn), ct))
        {
            throw new CustodyConflictException("The agent has no contract in force on the transfer date.");
        }
    }
}

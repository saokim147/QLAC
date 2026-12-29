using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using QLAC.Server.Modules.Custody.Stock;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record LossReportLineInput(
    long TemplateId,
    int? Quantity = null,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record RecordLossReportRequest(
    string Kind,
    long CustodianId,
    DateOnly DiscoveredOn,
    string Reason,
    IReadOnlyList<LossReportLineInput> Lines,
    long? RetailAgentId = null);

public sealed class RecordLossReportValidator : AbstractValidator<RecordLossReportRequest>
{
    public RecordLossReportValidator()
    {
        RuleFor(x => x.Kind)
            .Must(kind => LossReportKind.All.Contains(kind))
            .WithMessage("Kind must be LOST or DAMAGED.");
        RuleFor(x => x.CustodianId).GreaterThan(0);
        RuleFor(x => x.RetailAgentId).GreaterThan(0).When(x => x.RetailAgentId is not null);
        RuleFor(x => x.DiscoveredOn).NotEmpty();
        RuleFor(x => x.DiscoveredOn)
            .Must(day => day <= VietnamTime.Today)
            .WithMessage("The discovery date cannot be in the future.");
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(1000);
        RuleFor(x => x.Lines).NotEmpty();
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.TemplateId).GreaterThan(0);
            line.RuleFor(x => x.Quantity).GreaterThan(0).When(x => x.Quantity is not null);
        });
    }
}

public static class RecordLossReportHandler
{
    public static async Task<long> Handle(
        RecordLossReportRequest command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var reportedBy = actorAccessor.Current.Require(Permissions.LossReport, command.CustodianId);

        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        if (!hierarchy.Contains(command.CustodianId))
        {
            throw VoucherLineRules.Invalid(nameof(command.CustodianId), "Unknown custodian.");
        }

        if (command.RetailAgentId is { } agentId && !await db.RetailAgents.AnyAsync(a => a.Id == agentId, ct))
        {
            throw VoucherLineRules.Invalid(nameof(command.RetailAgentId), "Unknown agent.");
        }

        var templates = new Dictionary<long, CatalogTemplateSnapshot>();
        var lines = new List<LossReportLine>();
        foreach (var (index, input) in command.Lines.Index())
        {
            if (!templates.TryGetValue(input.TemplateId, out var template))
            {
                template = await RecallRules.GetTemplateAsync(bus, input.TemplateId, $"Lines[{index}].TemplateId", ct);
                templates[input.TemplateId] = template;
            }

            var (quantity, seqFrom, seqTo) = VoucherLineRules.ParseCountedLine(
                template, input.Quantity, input.SerialFrom, input.SerialTo, index);
            lines.Add(new LossReportLine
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
            "The report contains overlapping serial ranges.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var report = new LossReport
            {
                Code = await VoucherCodes.NextAsync(db, VoucherCodes.LossReport, db.LossReports.Select(r => r.Code), ct),
                Kind = command.Kind,
                CustodianId = command.CustodianId,
                ApproverCustodianId = hierarchy.ParentOf(command.CustodianId) ?? command.CustodianId,
                RetailAgentId = command.RetailAgentId,
                DiscoveredOn = command.DiscoveredOn,
                Reason = command.Reason.Trim(),
                Status = LossReportStatus.Pending,
                ReportedBy = reportedBy,
                ReportedAt = DateTimeOffset.UtcNow,
                Lines = lines
            };
            await new CustodyStock(db).EnsureFreeAsync(
                new StockPlace(report.CustodianId, report.RetailAgentId), report.ToStockLines(), templates, ct);
            db.LossReports.Add(report);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return report.Id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }
}

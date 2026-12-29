using System.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record GetUsageReport(long CustodianId, DateOnly From, DateOnly To);

public sealed record UsageReport(long CustodianId, DateOnly From, DateOnly To, UsageReportRow[] Rows);

public sealed record UsageReportRow(
    long CustodianId,
    long TemplateId,
    long Opening,
    long Received,
    long RecalledFromBelow,
    long AllocatedDown,
    long ReturnedUp,
    long Issued,
    long Lost,
    long Damaged,
    long Closing);

public sealed class GetUsageReportValidator : AbstractValidator<GetUsageReport>
{
    public GetUsageReportValidator()
    {
        RuleFor(x => x.CustodianId).GreaterThan(0);
        RuleFor(x => x.From).NotEmpty();
        RuleFor(x => x.To)
            .GreaterThanOrEqualTo(x => x.From)
            .WithMessage("The end date must be on or after the start date.")
            .LessThan(DateOnly.MaxValue);
    }
}

public static class GetUsageReportHandler
{
    private sealed class Movement
    {
        public long CustodianId { get; init; }
        public long TemplateId { get; init; }
        public bool IsInPeriod { get; init; }
        public long Quantity { get; init; }
    }

    public static async Task<UsageReport> Handle(
        GetUsageReport query,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded || !actor.CanViewCustodian(query.CustodianId))
        {
            throw new ForbiddenAccessException("You can only view the usage report of your assigned custodian.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);

        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        if (!hierarchy.Contains(query.CustodianId))
        {
            throw VoucherLineRules.Invalid(nameof(query.CustodianId), "Unknown custodian.");
        }

        var unitIds = hierarchy.GetSubtree(query.CustodianId).Where(actor.CanViewCustodian).ToArray();
        var (firstDay, lastDay) = (query.From, query.To);
        var start = VietnamTime.StartOf(firstDay);
        var end = VietnamTime.StartOf(lastDay.AddDays(1));

        Task<Movement[]> SumAsync(IQueryable<StockMovement> movements) => movements
            .Where(m => unitIds.Contains(m.CustodianId) && (m.Day <= lastDay || m.At < end))
            .GroupBy(m => new { m.CustodianId, m.TemplateId, IsInPeriod = m.Day >= firstDay || m.At >= start })
            .Select(g => new Movement
            {
                CustodianId = g.Key.CustodianId,
                TemplateId = g.Key.TemplateId,
                IsInPeriod = g.Key.IsInPeriod,
                Quantity = g.Sum(m => m.Quantity)
            })
            .ToArrayAsync(ct);

        var stock = new StockMovements(db);
        var receipts = await SumAsync(stock.Receipts);
        var allocatedIn = await SumAsync(stock.AllocatedIn);
        var allocatedDown = await SumAsync(stock.AllocatedDown);
        var recalledFromBelow = await SumAsync(stock.RecalledFromBelow);
        var returnedUp = await SumAsync(stock.ReturnedUp);
        var issued = await SumAsync(stock.Issued);
        var lost = await SumAsync(stock.Lost);
        var damaged = await SumAsync(stock.Damaged);

        Movement[] incoming = [.. receipts, .. allocatedIn, .. recalledFromBelow];
        Movement[] outgoing = [.. allocatedDown, .. returnedUp, .. issued, .. lost, .. damaged];

        var rows = incoming.Concat(outgoing)
            .Select(m => (m.CustodianId, m.TemplateId))
            .Distinct()
            .Order()
            .Select(key =>
            {
                long Sum(IEnumerable<Movement> movements, bool isInPeriod) => movements
                    .Where(m => (m.CustodianId, m.TemplateId) == key && m.IsInPeriod == isInPeriod)
                    .Sum(m => m.Quantity);

                var opening = Sum(incoming, false) - Sum(outgoing, false);
                return new UsageReportRow(
                    key.CustodianId,
                    key.TemplateId,
                    opening,
                    Sum(receipts, true) + Sum(allocatedIn, true),
                    Sum(recalledFromBelow, true),
                    Sum(allocatedDown, true),
                    Sum(returnedUp, true),
                    Sum(issued, true),
                    Sum(lost, true),
                    Sum(damaged, true),
                    opening + Sum(incoming, true) - Sum(outgoing, true));
            })
            .Where(row => row is not
            {
                Opening: 0, Received: 0, RecalledFromBelow: 0, AllocatedDown: 0, ReturnedUp: 0, Issued: 0, Lost: 0, Damaged: 0
            })
            .ToArray();

        return new UsageReport(query.CustodianId, firstDay, lastDay, rows);
    }
}

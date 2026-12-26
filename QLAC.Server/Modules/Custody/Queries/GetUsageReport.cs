using System.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;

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

        Task<Movement[]> SumAsync(IQueryable<Movement> movements) => movements
            .Where(m => unitIds.Contains(m.CustodianId))
            .GroupBy(m => new { m.CustodianId, m.TemplateId, m.IsInPeriod })
            .Select(g => new Movement
            {
                CustodianId = g.Key.CustodianId,
                TemplateId = g.Key.TemplateId,
                IsInPeriod = g.Key.IsInPeriod,
                Quantity = g.Sum(m => m.Quantity)
            })
            .ToArrayAsync(ct);

        var receipts = await SumAsync(
            from r in db.StockReceipts
            where r.ReceivedOn <= lastDay
            from l in r.Lines
            select new Movement
            {
                CustodianId = r.ReceivingCustodianId,
                TemplateId = l.TemplateId,
                IsInPeriod = r.ReceivedOn >= firstDay,
                Quantity = l.SeqTo - l.SeqFrom + 1 ?? l.Quantity
            });

        var confirmed = db.Allocations.Where(a => a.Status == "CONFIRMED" && a.ConfirmedAt < end);
        var allocatedIn = await SumAsync(
            from a in confirmed
            from l in a.Lines
            select new Movement
            {
                CustodianId = a.ToCustodianId,
                TemplateId = l.TemplateId,
                IsInPeriod = a.ConfirmedAt >= start,
                Quantity = l.SeqTo - l.SeqFrom + 1 ?? l.Quantity
            });
        var allocatedDown = await SumAsync(
            from a in confirmed
            from l in a.Lines
            select new Movement
            {
                CustodianId = a.FromCustodianId,
                TemplateId = l.TemplateId,
                IsInPeriod = a.ConfirmedAt >= start,
                Quantity = l.SeqTo - l.SeqFrom + 1 ?? l.Quantity
            });

        var recalled = db.Recalls.Where(r => r.Status == RecallStatus.Confirmed && r.ClosedAt < end);
        var recalledFromBelow = await SumAsync(
            from r in recalled
            from x in r.Returns
            where x.SentBackAt == null
            from l in x.Lines
            select new Movement
            {
                CustodianId = r.SuperiorCustodianId,
                TemplateId = l.TemplateId,
                IsInPeriod = r.ClosedAt >= start,
                Quantity = l.Quantity
            });
        var returnedUp = await SumAsync(
            from r in recalled
            from x in r.Returns
            where x.SentBackAt == null
            from l in x.Lines
            select new Movement
            {
                CustodianId = r.SubordinateCustodianId,
                TemplateId = l.TemplateId,
                IsInPeriod = r.ClosedAt >= start,
                Quantity = l.Quantity
            });

        var issued = await SumAsync(
            from d in db.TemporaryDeclarations
            where d.Status == TemporaryDeclarationStatus.Recorded && d.IssuedAt < end
            from l in d.Lines
            select new Movement
            {
                CustodianId = d.HolderCustodianId,
                TemplateId = l.TemplateId,
                IsInPeriod = d.IssuedAt >= start,
                Quantity = l.Quantity
            });

        Movement[] incoming = [.. receipts, .. allocatedIn, .. recalledFromBelow];
        Movement[] outgoing = [.. allocatedDown, .. returnedUp, .. issued];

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
                    opening + Sum(incoming, true) - Sum(outgoing, true));
            })
            .Where(row => row is not
            {
                Opening: 0, Received: 0, RecalledFromBelow: 0, AllocatedDown: 0, ReturnedUp: 0, Issued: 0
            })
            .ToArray();

        return new UsageReport(query.CustodianId, firstDay, lastDay, rows);
    }
}

using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Stock;

internal sealed class StockMovement
{
    public long CustodianId { get; init; }
    public long TemplateId { get; init; }
    public DateOnly? Day { get; init; }
    public DateTimeOffset? At { get; init; }
    public long Quantity { get; init; }
}

internal sealed class StockMovements(CustodyDbContext db)
{
    public IQueryable<StockMovement> Receipts =>
        from r in db.StockReceipts
        from l in r.Lines
        select new StockMovement
        {
            CustodianId = r.ReceivingCustodianId,
            TemplateId = l.TemplateId,
            Day = r.ReceivedOn,
            At = null,
            Quantity = l.SeqTo - l.SeqFrom + 1 ?? l.Quantity
        };

    public IQueryable<StockMovement> AllocatedIn =>
        from a in db.Allocations
        where a.Status == "CONFIRMED"
        from l in a.Lines
        select new StockMovement
        {
            CustodianId = a.ToCustodianId,
            TemplateId = l.TemplateId,
            Day = null,
            At = a.ConfirmedAt,
            Quantity = l.SeqTo - l.SeqFrom + 1 ?? l.Quantity
        };

    public IQueryable<StockMovement> AllocatedDown =>
        from a in db.Allocations
        where a.Status == "CONFIRMED"
        from l in a.Lines
        select new StockMovement
        {
            CustodianId = a.FromCustodianId,
            TemplateId = l.TemplateId,
            Day = null,
            At = a.ConfirmedAt,
            Quantity = l.SeqTo - l.SeqFrom + 1 ?? l.Quantity
        };

    public IQueryable<StockMovement> RecalledFromBelow =>
        from r in db.Recalls
        where r.Status == RecallStatus.Confirmed
        from x in r.Returns
        where x.SentBackAt == null
        from l in x.Lines
        select new StockMovement
        {
            CustodianId = r.SuperiorCustodianId,
            TemplateId = l.TemplateId,
            Day = null,
            At = r.ClosedAt,
            Quantity = l.Quantity
        };

    public IQueryable<StockMovement> ReturnedUp =>
        from r in db.Recalls
        where r.Status == RecallStatus.Confirmed
        from x in r.Returns
        where x.SentBackAt == null
        from l in x.Lines
        select new StockMovement
        {
            CustodianId = r.SubordinateCustodianId,
            TemplateId = l.TemplateId,
            Day = null,
            At = r.ClosedAt,
            Quantity = l.Quantity
        };

    public IQueryable<StockMovement> Issued =>
        from d in db.TemporaryDeclarations
        where d.Status == TemporaryDeclarationStatus.Recorded
        from l in d.Lines
        select new StockMovement
        {
            CustodianId = d.HolderCustodianId,
            TemplateId = l.TemplateId,
            Day = null,
            At = d.IssuedAt,
            Quantity = l.Quantity
        };

    public IQueryable<StockMovement> Lost => WrittenOff(LossReportKind.Lost);

    public IQueryable<StockMovement> Damaged => WrittenOff(LossReportKind.Damaged);

    private IQueryable<StockMovement> WrittenOff(string kind) =>
        from r in db.LossReports
        where r.Status == LossReportStatus.Approved && r.Kind == kind
        from l in r.Lines
        select new StockMovement
        {
            CustodianId = r.CustodianId,
            TemplateId = l.TemplateId,
            Day = null,
            At = r.DecidedAt,
            Quantity = l.Quantity
        };

    public async Task<long> GetLowestBalanceSinceAsync(
        long custodianId, long templateId, DateOnly firstDay, CancellationToken ct)
    {
        var changes = new SortedDictionary<DateOnly, long> { [firstDay] = 0 };

        async Task AddAsync(IQueryable<StockMovement> movements, int sign)
        {
            var moved = await movements
                .Where(m => m.CustodianId == custodianId && m.TemplateId == templateId)
                .Select(m => new { m.Day, m.At, m.Quantity })
                .ToArrayAsync(ct);
            foreach (var movement in moved)
            {
                var day = movement.Day ?? VietnamTime.DayOf(movement.At!.Value);
                day = day < firstDay ? firstDay : day;
                changes[day] = changes.GetValueOrDefault(day) + sign * movement.Quantity;
            }
        }

        await AddAsync(Receipts, 1);
        await AddAsync(AllocatedIn, 1);
        await AddAsync(RecalledFromBelow, 1);
        await AddAsync(AllocatedDown, -1);
        await AddAsync(ReturnedUp, -1);
        await AddAsync(Issued, -1);
        await AddAsync(Lost, -1);
        await AddAsync(Damaged, -1);

        var balance = 0L;
        return changes.Values.Select(change => balance += change).Min();
    }
}

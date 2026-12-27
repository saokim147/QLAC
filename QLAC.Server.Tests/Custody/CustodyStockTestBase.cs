using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public abstract class CustodyStockTestBase : IAsyncLifetime
{
    protected const long Serialized = 1;
    protected const long Quantity = 2;

    protected static readonly SerialSchema Schema = new() { Id = 1, Kind = "PREFIXED", Prefix = "CS-", SequenceLength = 4 };
    protected static readonly Dictionary<long, CatalogTemplateSnapshot> Templates = new()
    {
        [Serialized] = new(Template(Serialized), Schema),
        [Quantity] = new(Template(Quantity), null),
    };

    private PostgresTestDatabase _database = null!;
    private int _codes;

    public async Task InitializeAsync() => _database = await PostgresTestDatabase.CreateAsync();

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    protected CustodyDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql(_database.ConnectionString).Options);

    private protected async Task ReceiveAsync(params StockLine[] lines)
    {
        await using var db = CreateContext();
        await new CustodyStock(db).ReceiveAsync(Headquarters, lines, Templates, default);
        await db.SaveChangesAsync();
    }

    private protected (StockVoucher Voucher, Func<long> Id) AddVoucher(CustodyDbContext db, bool isRecall, long giver, long receiver)
    {
        if (!isRecall)
        {
            var allocation = NewAllocation(giver, receiver);
            db.Add(allocation);
            return (StockVoucher.Of(allocation), () => allocation.Id);
        }

        var recall = new Recall
        {
            Code = $"R-{++_codes}",
            SuperiorCustodianId = receiver,
            SubordinateCustodianId = giver,
            RequestedOn = new DateOnly(2026, 12, 24),
            Reason = "test",
            Status = RecallStatus.Returned,
            RequestedBy = "test",
            RequestedAt = DateTimeOffset.UtcNow
        };
        db.Add(recall);
        return (StockVoucher.Of(recall), () => recall.Id);
    }

    protected Allocation NewAllocation(long giver, long receiver) => new()
    {
        Code = $"A-{++_codes}",
        FromCustodianId = giver,
        ToCustodianId = receiver,
        AllocatedOn = new DateOnly(2026, 12, 24),
        Status = "PENDING_CONFIRMATION",
        RecordedBy = "test"
    };

    protected static PublicationTemplate Template(long id) => new()
    {
        Id = id,
        Code = $"T-{id}",
        Name = "Stock test",
        ItemKind = "CERTIFICATE",
        Status = "ACTIVE",
        OwnershipScope = "HQ_SHARED",
        ManagementUnitId = 1
    };

    private protected static SerialLine Serials(int number, long from, long to) =>
        new(number, Serialized, from, to, Serial(from), Serial(to));

    protected static string Serial(long sequence) => SerialNumberCodec.Format(sequence, Schema);

    private protected static IEnumerable<long> Sequences(IEnumerable<StockLine> lines) =>
        lines.OfType<SerialLine>().SelectMany(l => Range(l.SeqFrom, l.SeqTo));

    protected static IEnumerable<long> Range(long from, long to)
    {
        for (var sequence = from; sequence <= to; sequence++)
        {
            yield return sequence;
        }
    }
}

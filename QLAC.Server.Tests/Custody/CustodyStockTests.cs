using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Xunit;

namespace QLAC.Server.Tests.Custody;

/// <summary>Stock movements called directly, without handlers or the catalog database.</summary>
public class CustodyStockTests : IAsyncLifetime
{
    private const long Serialized = 1;
    private const long Quantity = 2;

    private static readonly SerialSchema Schema = new() { Id = 1, Kind = "PREFIXED", Prefix = "CS-", SequenceLength = 4 };
    private static readonly Dictionary<long, CatalogTemplateSnapshot> Templates = new()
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

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    public async Task Random_movements_never_create_lose_or_overlap_stock(int seed)
    {
        var random = new Random(seed);
        // The expected stock: who has each serial and which voucher holds it, and the balance of each custodian.
        var serials = new SortedDictionary<long, (long Custodian, int? Voucher)>();
        var available = new Dictionary<long, int> { [1] = 0, [2] = 0, [3] = 0 };
        var inTransit = new Dictionary<long, int> { [1] = 0, [2] = 0, [3] = 0 };
        var open = new List<(int Key, long Id, bool IsRecall, long Giver, long Receiver, StockLine[] Lines)>();
        var outcomes = new Dictionary<string, int>();
        void Count(string outcome) => outcomes[outcome] = outcomes.GetValueOrDefault(outcome) + 1;
        var (nextSerial, nextVoucher) = (1L, 1);

        for (var step = 0; step < 120; step++)
        {
            await using var db = CreateContext();
            var stock = new CustodyStock(db);
            var action = random.Next(10);
            if (action < 2 || serials.Count == 0)
            {
                // Often touches the previous range, so that holdings must merge.
                var from = nextSerial + (random.Next(3) == 0 ? 1 : 0);
                var to = from + random.Next(1, 12);
                var (custodian, units) = ((long)random.Next(1, 4), random.Next(1, 30));
                await stock.ReceiveAsync(custodian, [Serials(1, from, to), new QuantityLine(2, Quantity, units)], Templates, default);
                await db.SaveChangesAsync();
                for (var serial = from; serial <= to; serial++)
                {
                    serials[serial] = (custodian, null);
                }

                available[custodian] += units;
                nextSerial = to + 1;
                Count("received");
            }
            else if (action < 7 || open.Count == 0)
            {
                // A recall goes from #2 to #1, an allocation between any two.
                var isRecall = random.Next(3) == 0;
                var giver = isRecall ? 2 : (long)random.Next(1, 4);
                var receiver = isRecall ? 1 : giver % 3 + 1;
                var owned = serials.Where(s => s.Value == (giver, null)).Select(s => s.Key).ToArray();
                var from = owned.Length > 0 && random.Next(5) > 0
                    ? owned[random.Next(owned.Length)]
                    : random.NextInt64(1, nextSerial);
                var to = from + random.Next(5);
                // Two lines from one template: the second must see what the first already took.
                StockLine[] lines =
                [
                    Serials(1, from, to),
                    Serials(2, to + 1, to + 2),
                    new QuantityLine(3, Quantity, random.Next(1, 8)),
                    new QuantityLine(4, Quantity, random.Next(1, 8)),
                ];
                lines = [.. lines.Where(_ => random.Next(3) > 0)];
                if (lines.Length == 0)
                {
                    continue;
                }

                var wanted = Sequences(lines).ToArray();
                var units = lines.OfType<QuantityLine>().Sum(l => l.Quantity);
                var possible = wanted.All(s => serials.TryGetValue(s, out var at) && at == (giver, null)) && units <= available[giver];

                var (voucher, id) = AddVoucher(db, isRecall, giver, receiver);
                var reserve = () => stock.ReserveAsync(voucher, lines, Templates, default);
                if (!possible)
                {
                    await Assert.ThrowsAsync<CustodyConflictException>(reserve);
                    Count("refused");
                }
                else
                {
                    await reserve();
                    await db.SaveChangesAsync();
                    foreach (var serial in wanted)
                    {
                        serials[serial] = (giver, nextVoucher);
                    }

                    available[giver] -= units;
                    inTransit[giver] += units;
                    open.Add((nextVoucher++, id(), isRecall, giver, receiver, lines));
                    Count(isRecall ? "recalled" : "allocated");
                }
            }
            else
            {
                var chosen = open[random.Next(open.Count)];
                if (random.Next(3) == 0)
                {
                    await AdjustAsync(db, stock, chosen);
                    await AssertStockAsync($"seed {seed}, step {step}");
                    continue;
                }

                var backToGiver = random.Next(3) == 0;
                var target = backToGiver ? chosen.Giver : chosen.Receiver;
                var voucher = await FindVoucherAsync(db, chosen.IsRecall, chosen.Id);
                await stock.ReleaseAsync(voucher, target, chosen.Lines, default);
                await db.SaveChangesAsync();
                foreach (var serial in Sequences(chosen.Lines))
                {
                    serials[serial] = (target, null);
                }

                var units = chosen.Lines.OfType<QuantityLine>().Sum(l => l.Quantity);
                inTransit[chosen.Giver] -= units;
                available[target] += units;
                open.Remove(chosen);
                Count(backToGiver ? "sent back" : "delivered");
            }

            await AssertStockAsync($"seed {seed}, step {step}");
        }

        // Every kind of movement must have happened, or the run proves little.
        Assert.Equal(
            ["adjusted", "adjustment refused", "allocated", "delivered", "recalled", "received", "refused", "sent back"],
            outcomes.Keys.Order(StringComparer.Ordinal));

        static async Task<StockVoucher> FindVoucherAsync(CustodyDbContext db, bool isRecall, long id) => isRecall
            ? StockVoucher.Of(await db.Recalls.SingleAsync(r => r.Id == id))
            : StockVoucher.Of(await db.Allocations.SingleAsync(a => a.Id == id));

        // Releases a voucher's stock and reserves slightly different lines, all in one save.
        async Task AdjustAsync(
            CustodyDbContext db,
            CustodyStock stock,
            (int Key, long Id, bool IsRecall, long Giver, long Receiver, StockLine[] Lines) old)
        {
            var (first, last) = (random.Next(-4, 5), random.Next(0, 3));
            var tooMuch = random.Next(3) == 0 ? 5000 : 0; // Serials and units that nobody has.
            first += tooMuch;
            StockLine[] lines = [.. old.Lines.Select((line, i) => (StockLine)(line is SerialLine s
                ? Serials(i + 1, Math.Max(1, s.SeqFrom + first), Math.Max(1, s.SeqTo + first) + (i == old.Lines.Length - 1 ? last : 0))
                : new QuantityLine(i + 1, Quantity, tooMuch + random.Next(1, 12))))];
            var wanted = Sequences(lines).ToArray();
            var oldUnits = old.Lines.OfType<QuantityLine>().Sum(l => l.Quantity);
            var units = lines.OfType<QuantityLine>().Sum(l => l.Quantity);
            var possible = wanted.Distinct().Count() == wanted.Length &&
                wanted.All(s => serials.TryGetValue(s, out var at) && (at == (old.Giver, null) || at == (old.Giver, old.Key))) &&
                units <= available[old.Giver] + oldUnits;

            var voucher = await FindVoucherAsync(db, old.IsRecall, old.Id);
            await stock.ReleaseAsync(voucher, old.Giver, old.Lines, default);
            var reserve = () => stock.ReserveAsync(voucher, lines, Templates, default);
            if (!possible)
            {
                await Assert.ThrowsAsync<CustodyConflictException>(reserve);
                Count("adjustment refused");
                return;
            }

            await reserve();
            await db.SaveChangesAsync();
            foreach (var serial in Sequences(old.Lines))
            {
                serials[serial] = (old.Giver, null);
            }

            foreach (var serial in wanted)
            {
                serials[serial] = (old.Giver, old.Key);
            }

            available[old.Giver] += oldUnits - units;
            inTransit[old.Giver] += units - oldUnits;
            open[open.IndexOf(old)] = old with { Lines = lines };
            Count("adjusted");
        }

        async Task AssertStockAsync(string at)
        {
            await using var db = CreateContext();
            var holdings = await db.SerialHoldings.AsNoTracking().OrderBy(h => h.SeqFrom).ToListAsync();
            var actual = holdings.SelectMany(h => Range(h.SeqFrom, h.SeqTo).Select(s =>
                (s, h.CustodianId, open.Where(v => v.Id == (v.IsRecall ? h.LockedByRecallId : h.LockedByAllocationId))
                    .Select(v => (int?)v.Key).SingleOrDefault()))).ToArray();
            var expected = serials.Select(s => (s.Key, s.Value.Custodian, s.Value.Voucher)).ToArray();
            Assert.True(expected.SequenceEqual(actual), $"Serials differ at {at}.");
            Assert.All(holdings, h =>
            {
                Assert.Equal((Serial(h.SeqFrom), Serial(h.SeqTo)), (h.SerialFrom, h.SerialTo));
                Assert.Equal(h.Status == "IN_TRANSIT", h.LockedByAllocationId is not null || h.LockedByRecallId is not null);
            });

            // Available ranges that touch are always one holding, or a later range across them would be refused.
            Assert.DoesNotContain(holdings.Zip(holdings.Skip(1)), pair =>
                pair.First.SeqTo + 1 == pair.Second.SeqFrom &&
                pair.First.CustodianId == pair.Second.CustodianId &&
                pair.First.Status == "AVAILABLE" && pair.Second.Status == "AVAILABLE");

            var balances = await db.QuantityBalances.AsNoTracking().ToDictionaryAsync(b => b.CustodianId);
            var stock = new CustodyStock(db);
            foreach (var custodian in available.Keys)
            {
                var balance = balances.GetValueOrDefault(custodian);
                Assert.True(
                    (available[custodian], inTransit[custodian]) == (balance?.AvailableQuantity ?? 0, balance?.InTransitQuantity ?? 0),
                    $"Balance of #{custodian} differs at {at}.");
                Assert.Equal(available[custodian], await stock.CountAvailableAsync(custodian, Quantity, default));
                Assert.Equal(
                    serials.Values.Count(s => s == (custodian, null)),
                    await stock.CountAvailableAsync(custodian, Serialized, default));
            }
        }
    }

    [Fact]
    public async Task A_shortage_names_the_line_and_what_is_left()
    {
        await ReceiveAsync(Serials(1, 1, 10), new QuantityLine(2, Quantity, 100));

        Assert.Equal(
            "Line 2: 60 needed, but only 40 available.",
            await RefusalAsync(new QuantityLine(1, Quantity, 60), new QuantityLine(2, Quantity, 60)));
        Assert.Equal(
            "Line 3: serials CS-0008 to CS-0011 are not all available.",
            await RefusalAsync(Serials(3, 8, 11)));

        async Task<string> RefusalAsync(params StockLine[] lines)
        {
            await using var db = CreateContext();
            var (voucher, _) = AddVoucher(db, isRecall: false, giver: 1, receiver: 2);
            return (await Assert.ThrowsAsync<CustodyConflictException>(
                () => new CustodyStock(db).ReserveAsync(voucher, lines, Templates, default))).Message;
        }
    }

    [Fact]
    public async Task Only_the_lines_that_were_reserved_can_be_released()
    {
        await ReceiveAsync(Serials(1, 1, 10), new QuantityLine(2, Quantity, 100));
        await using var db = CreateContext();
        var (voucher, _) = AddVoucher(db, isRecall: false, giver: 1, receiver: 2);
        var stock = new CustodyStock(db);
        await stock.ReserveAsync(voucher, [Serials(1, 1, 5), new QuantityLine(2, Quantity, 10)], Templates, default);
        await db.SaveChangesAsync();

        foreach (StockLine[] wrong in new StockLine[][]
        {
            [new QuantityLine(2, Quantity, 10)],
            [Serials(1, 1, 4), new QuantityLine(2, Quantity, 10)],
            [Serials(1, 1, 5), new QuantityLine(2, Quantity, 11)],
        })
        {
            await Assert.ThrowsAsync<InvalidOperationException>(() => stock.ReleaseAsync(voucher, 2, wrong, default));
        }
    }

    [Fact]
    public async Task Stock_cannot_be_reserved_for_a_voucher_that_is_not_being_saved()
    {
        await using var db = CreateContext();
        var voucher = StockVoucher.Of(NewAllocation(1, 2));

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => new CustodyStock(db).ReserveAsync(voucher, [Serials(1, 1, 5)], Templates, default));
    }

    private CustodyDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql(_database.ConnectionString).Options);

    private async Task ReceiveAsync(params StockLine[] lines)
    {
        await using var db = CreateContext();
        await new CustodyStock(db).ReceiveAsync(1, lines, Templates, default);
        await db.SaveChangesAsync();
    }

    private (StockVoucher Voucher, Func<long> Id) AddVoucher(CustodyDbContext db, bool isRecall, long giver, long receiver)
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

    private Allocation NewAllocation(long giver, long receiver) => new()
    {
        Code = $"A-{++_codes}",
        FromCustodianId = giver,
        ToCustodianId = receiver,
        AllocatedOn = new DateOnly(2026, 12, 24),
        Status = "PENDING_CONFIRMATION",
        RecordedBy = "test"
    };

    private static PublicationTemplate Template(long id) => new()
    {
        Id = id,
        Code = $"T-{id}",
        Name = "Stock test",
        ItemKind = "CERTIFICATE",
        Status = "ACTIVE",
        OwnershipScope = "HQ_SHARED",
        ManagementUnitId = 1
    };

    private static SerialLine Serials(int number, long from, long to) =>
        new(number, Serialized, from, to, Serial(from), Serial(to));

    private static string Serial(long sequence) => SerialNumberCodec.Format(sequence, Schema);

    private static IEnumerable<long> Sequences(IEnumerable<StockLine> lines) =>
        lines.OfType<SerialLine>().SelectMany(l => Range(l.SeqFrom, l.SeqTo));

    private static IEnumerable<long> Range(long from, long to)
    {
        for (var sequence = from; sequence <= to; sequence++)
        {
            yield return sequence;
        }
    }
}

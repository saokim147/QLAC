using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public abstract class RandomStockMovementTests(int seed) : CustodyStockTestBase
{
    [Fact]
    public async Task Random_movements_never_create_lose_or_overlap_stock()
    {
        var random = new Random(seed);
        var serials = new SortedDictionary<long, (long Custodian, int? Voucher)>();
        long[] custodians = [Headquarters, CompanyA, CompanyB];
        var available = custodians.ToDictionary(id => id, _ => 0);
        var inTransit = custodians.ToDictionary(id => id, _ => 0);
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
                var from = nextSerial + (random.Next(3) == 0 ? 1 : 0);
                var to = from + random.Next(1, 12);
                var (custodian, units) = (custodians[random.Next(3)], random.Next(1, 30));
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
                var isRecall = random.Next(3) == 0;
                var giver = isRecall ? CompanyA : custodians[random.Next(3)];
                var receiver = isRecall ? Headquarters : custodians[(Array.IndexOf(custodians, giver) + 1) % 3];
                var owned = serials.Where(s => s.Value == (giver, null)).Select(s => s.Key).ToArray();
                var from = owned.Length > 0 && random.Next(5) > 0
                    ? owned[random.Next(owned.Length)]
                    : random.NextInt64(1, nextSerial);
                var to = from + random.Next(5);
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

        Assert.Equal(
            ["adjusted", "adjustment refused", "allocated", "delivered", "recalled", "received", "refused", "sent back"],
            outcomes.Keys.Order(StringComparer.Ordinal));

        static async Task<StockVoucher> FindVoucherAsync(CustodyDbContext db, bool isRecall, long id) => isRecall
            ? StockVoucher.Of(await db.Recalls.SingleAsync(r => r.Id == id))
            : StockVoucher.Of(await db.Allocations.SingleAsync(a => a.Id == id));

        async Task AdjustAsync(
            CustodyDbContext db,
            CustodyStock stock,
            (int Key, long Id, bool IsRecall, long Giver, long Receiver, StockLine[] Lines) old)
        {
            var (first, last) = (random.Next(-4, 5), random.Next(0, 3));
            var tooMuch = random.Next(3) == 0 ? 5000 : 0;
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
}

public sealed class RandomStockMovementSeed1Tests() : RandomStockMovementTests(1);

public sealed class RandomStockMovementSeed2Tests() : RandomStockMovementTests(2);

public sealed class RandomStockMovementSeed3Tests() : RandomStockMovementTests(3);

using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Stock;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class CustodyStockTests : CustodyStockTestBase
{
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
            var (voucher, _) = AddVoucher(db, isRecall: false, giver: Headquarters, receiver: CompanyA);
            return (await Assert.ThrowsAsync<CustodyConflictException>(
                () => new CustodyStock(db).ReserveAsync(voucher, lines, Templates, default))).Message;
        }
    }

    [Fact]
    public async Task Only_the_lines_that_were_reserved_can_be_released()
    {
        await ReceiveAsync(Serials(1, 1, 10), new QuantityLine(2, Quantity, 100));
        await using var db = CreateContext();
        var (voucher, _) = AddVoucher(db, isRecall: false, giver: Headquarters, receiver: CompanyA);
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
            await Assert.ThrowsAsync<InvalidOperationException>(() => stock.ReleaseAsync(voucher, CompanyA, wrong, default));
        }
    }

    [Fact]
    public async Task Stock_cannot_be_reserved_for_a_voucher_that_is_not_being_saved()
    {
        await using var db = CreateContext();
        var voucher = StockVoucher.Of(NewAllocation(Headquarters, CompanyA));

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => new CustodyStock(db).ReserveAsync(voucher, [Serials(1, 1, 5)], Templates, default));
    }
}

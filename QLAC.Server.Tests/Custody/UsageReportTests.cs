using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class UsageReportTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly November1 = new(2026, 11, 1);
    private static readonly DateOnly November30 = new(2026, 11, 30);
    private static readonly DateOnly December1 = new(2026, 12, 1);
    private static readonly DateOnly December31 = new(2026, 12, 31);

    private ModuleTestDatabase _database = null!;
    private long _bookId;
    private long _serialId;
    private long _quantityId;
    private int _codes;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var book = new PackagingUnit { Name = "Quyển" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "UR-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(book, schema);
        _bookId = book.Id;
        _serialId = await TemplateAsync("SERIALIZED", schema.Id);
        _quantityId = await TemplateAsync("QUANTITY", null);

        await InvokeAsync<long>(new RecordStockReceiptRequest(Headquarters, November1, null,
        [
            new StockReceiptLineInput(_serialId, 10, _bookId, 1000m, await _database.AddPrintBatchAsync(_serialId, 10, Serial(1), Serial(100)), Serial(1), Serial(100)),
            new StockReceiptLineInput(_quantityId, 100, _bookId, 1000m, await _database.AddPrintBatchAsync(_quantityId, 100)),
        ]));
        await TransferAsync(Headquarters, CompanyA, 1, 40, 50, VietnamTime(2026, 11, 30, 23, 30));
        await TransferAsync(CompanyA, DepartmentA, 1, 20, 30, VietnamTime(2026, 12, 1, 0, 30));
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Movements_count_in_the_vietnam_day_they_happened_and_carry_into_the_next_period()
    {
        await DeclareAsync(DepartmentA, 1, 5, 12, VietnamTime(2026, 12, 5, 9, 0));

        Assert.Equal(
            [
                Row(CompanyA, _serialId, received: 40, closing: 40),
                Row(CompanyA, _quantityId, received: 50, closing: 50),
            ],
            await RowsAsync(CompanyA, November1, November30));
        Assert.Equal(
            [
                Row(CompanyA, _serialId, opening: 40, allocatedDown: 20, closing: 20),
                Row(CompanyA, _quantityId, opening: 50, allocatedDown: 30, closing: 20),
                Row(DepartmentA, _serialId, received: 20, issued: 5, closing: 15),
                Row(DepartmentA, _quantityId, received: 30, issued: 12, closing: 18),
            ],
            await RowsAsync(CompanyA, December1, December31));
        Assert.Equal(
            [
                Row(Headquarters, _serialId, received: 100, allocatedDown: 40, closing: 60),
                Row(Headquarters, _quantityId, received: 100, allocatedDown: 50, closing: 50),
            ],
            (await RowsAsync(Headquarters, November1, November30)).Where(r => r.CustodianId == Headquarters).ToArray());
        Assert.All(await RowsAsync(DepartmentA, December1, December31), row => Assert.Equal(DepartmentA, row.CustodianId));
    }

    [Fact]
    public async Task Cancelled_unconfirmed_and_sent_back_vouchers_do_not_count_and_closing_matches_the_stock_held()
    {
        await DeclareAsync(DepartmentA, 1, 5, 12, VietnamTime(2026, 12, 5, 9, 0));
        var cancelledId = await DeclareAsync(DepartmentA, 6, 6, 1, VietnamTime(2026, 12, 5, 9, 0));
        Assert.True(await InvokeAsync<bool>(new CancelTemporaryDeclaration(cancelledId, CompanyA, "Nhầm số")));
        await InvokeAsync<long>(Allocation(CompanyA, DepartmentA, 21, 22, 1));

        var recallId = await InvokeAsync<long>(new CreateRecallRequest(CompanyA, DepartmentA, December1, "Dư tồn",
            [new RecallLineInput(_serialId, 4), new RecallLineInput(_quantityId, 3)]));
        await ReturnAsync(recallId, 17);
        Assert.True(await InvokeAsync<bool>(new SendBackRecall(recallId, CompanyA, "Sai seri")));
        await ReturnAsync(recallId, 13);
        Assert.Equal(0, (await RowsAsync(DepartmentA, December1, December31)).Sum(r => r.ReturnedUp));
        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, CompanyA)));

        var rows = await RowsAsync(Headquarters, December1, December31);
        Assert.Equal(
            [
                Row(CompanyA, _serialId, opening: 40, recalledFromBelow: 4, allocatedDown: 20, closing: 24),
                Row(CompanyA, _quantityId, opening: 50, recalledFromBelow: 3, allocatedDown: 30, closing: 23),
                Row(DepartmentA, _serialId, received: 20, returnedUp: 4, issued: 5, closing: 11),
                Row(DepartmentA, _quantityId, received: 30, returnedUp: 3, issued: 12, closing: 15),
            ],
            rows.Where(r => r.CustodianId != 1).ToArray());
        foreach (var row in rows)
        {
            Assert.Equal(await HeldAsync(row.CustodianId, row.TemplateId), row.Closing);
        }
    }

    [Fact]
    public async Task A_period_that_ends_before_it_starts_or_an_unknown_unit_is_rejected()
    {
        Assert.Empty(await RowsAsync(CompanyB, November1, December31));
        await Assert.ThrowsAsync<ValidationException>(() => RowsAsync(CompanyA, December1, November30));
        await Assert.ThrowsAsync<ValidationException>(() => RowsAsync(TestIds.Missing, November1, December31));
    }

    private static UsageReportRow Row(
        long custodianId, long templateId, long opening = 0, long received = 0, long recalledFromBelow = 0,
        long allocatedDown = 0, long returnedUp = 0, long issued = 0, long closing = 0) =>
        new(custodianId, templateId, opening, received, recalledFromBelow, allocatedDown, returnedUp, issued, 0, 0, closing);

    private static DateTimeOffset VietnamTime(int year, int month, int day, int hour, int minute) =>
        new DateTimeOffset(year, month, day, hour, minute, 0, TimeSpan.FromHours(7)).ToUniversalTime();

    private static string Serial(int sequence) => $"UR-{sequence:0000}";

    private string NextCode() => $"U-{++_codes}";

    private async Task<T> InvokeAsync<T>(object message)
    {
        await using var scope = _database.CreateScope();
        return await scope.InvokeAsync<T>(message);
    }

    private Task<long> TemplateAsync(string trackingMode, long? schemaId) =>
        InvokeAsync<long>(new CreateCertificateTemplateRequest(
            NextCode(), 1, "Usage template", "QD-UR", November1, "HQ_SHARED",
            _bookId, _bookId, trackingMode, 1, "BLANK", schemaId));

    private CreateAllocationRequest Allocation(long from, long to, int serialFrom, int serialTo, int quantity) =>
        new(from, to, November1, null,
        [
            new AllocationLineInput(_serialId, 2, _bookId, Serial(serialFrom), Serial(serialTo)),
            new AllocationLineInput(_quantityId, quantity, _bookId),
        ]);

    private async Task TransferAsync(
        long from, long to, int serialFrom, int serialTo, int quantity, DateTimeOffset confirmedAt)
    {
        var id = await InvokeAsync<long>(Allocation(from, to, serialFrom, serialTo, quantity));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(id, to)));
        await using var db = _database.CreateCustodyContext();
        await db.Allocations.Where(a => a.Id == id)
            .ExecuteUpdateAsync(a => a.SetProperty(x => x.ConfirmedAt, confirmedAt));
    }

    private Task<long> DeclareAsync(long holder, int serialFrom, int serialTo, int quantity, DateTimeOffset issuedAt) =>
        InvokeAsync<long>(new RecordTemporaryDeclarationRequest(CompanyA, holder, issuedAt, IssuanceSource.Phone,
        [
            new TemporaryDeclarationLineInput(_serialId, null, Serial(serialFrom), Serial(serialTo)),
            new TemporaryDeclarationLineInput(_quantityId, quantity),
        ]));

    private async Task ReturnAsync(long recallId, int serialFrom) =>
        Assert.True(await InvokeAsync<bool>(new ReturnRecall(recallId, new ReturnRecallRequest(DepartmentA, December1,
        [
            new RecallReturnLineInput(_serialId, null, Serial(serialFrom), Serial(serialFrom + 3)),
            new RecallReturnLineInput(_quantityId, 3),
        ]))));

    private async Task<UsageReportRow[]> RowsAsync(long custodianId, DateOnly from, DateOnly to) =>
        (await InvokeAsync<UsageReport>(new GetUsageReport(custodianId, from, to))).Rows;

    private async Task<long> HeldAsync(long custodianId, long templateId)
    {
        var stock = await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId));
        return stock.SerialHoldings
                .Where(h => h.TemplateId == templateId && h.Status != "ISSUED")
                .Sum(h => h.SeqTo - h.SeqFrom + 1) +
            stock.QuantityBalances
                .Where(b => b.TemplateId == templateId)
                .Sum(b => b.AvailableQuantity + b.InTransitQuantity);
    }
}

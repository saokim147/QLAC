using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class TemporaryDeclarationTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);
    private static readonly DateTimeOffset IssuedAt = new(2026, 12, 11, 14, 0, 0, TimeSpan.FromHours(7));
    private static readonly DateTimeOffset ArrivedAt = IssuedAt.AddDays(-1).ToUniversalTime();

    private ModuleTestDatabase _database = null!;
    private long _unitId;
    private long _serialSchemaId;
    private long _serialId;
    private long _quantityId;
    private int _codes;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Tờ" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "TD-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, schema);
        (_unitId, _serialSchemaId) = (unit.Id, schema.Id);
        _serialId = await TemplateAsync("SERIALIZED", _serialSchemaId);
        _quantityId = await TemplateAsync("QUANTITY", null);

        await InvokeAsync<long>(new RecordStockReceiptRequest(Headquarters, Day, null,
        [
            new StockReceiptLineInput(_serialId, 100, _unitId, 1000m, await _database.AddPrintBatchAsync(_serialId, 100, Serial(1), Serial(100)), Serial(1), Serial(100)),
            new StockReceiptLineInput(_quantityId, 100, _unitId, 1000m, await _database.AddPrintBatchAsync(_quantityId, 100)),
        ]));
        await TransferAsync(Headquarters, CompanyA, 1, 40, 50);
        await TransferAsync(CompanyA, DepartmentA, 1, 20, 30);
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Declared_stock_leaves_the_available_stock_and_cancelling_brings_it_back()
    {
        var id = await DeclareAsync(CompanyA, DepartmentA, Range(5, 5), Range(8, 10), new(_quantityId, 12));

        Assert.Equal(
            "1-4 AVAILABLE,5-5 ISSUED,6-7 AVAILABLE,8-10 ISSUED,11-20 AVAILABLE", await SerialsAsync(DepartmentA));
        Assert.Equal((18, 0, 12), await BalanceAsync(DepartmentA));
        var recorded = await GetAsync(id);
        Assert.Equal(
            (TemporaryDeclarationStatus.Recorded, IssuanceSource.Phone, IssuedAt, "system"),
            (recorded.Status, recorded.Source, recorded.IssuedAt, recorded.RecordedBy));
        Assert.Equal([1, 3, 12], recorded.Lines.OrderBy(l => l.Id).Select(l => l.Quantity).ToArray());

        Assert.True(await CancelAsync(id, CompanyA));
        Assert.Equal("1-20 AVAILABLE", await SerialsAsync(DepartmentA));
        Assert.Equal((30, 0, 0), await BalanceAsync(DepartmentA));
        var cancelled = await GetAsync(id);
        Assert.Equal(
            (TemporaryDeclarationStatus.Cancelled, "system", "Nhầm số"),
            (cancelled.Status, cancelled.CancelledBy, cancelled.CancelReason));
    }

    [Fact]
    public async Task Issued_stock_cannot_be_declared_again_allocated_or_recalled()
    {
        await DeclareAsync(CompanyA, DepartmentA, Range(1, 20), new(_quantityId, 25));
        await DeclareAsync(CompanyA, CompanyA, Range(30, 30));

        await AssertConflictAsync(() => DeclareAsync(CompanyA, DepartmentA, Range(5, 5)));
        await AssertConflictAsync(() => DeclareAsync(Headquarters, DepartmentA, new TemporaryDeclarationLineInput(_quantityId, 6)));
        await AssertConflictAsync(() => InvokeAsync<long>(new CreateAllocationRequest(
            CompanyA, DepartmentA, Day, null, [new AllocationLineInput(_serialId, 1, _unitId, Serial(30), Serial(30))])));
        await AssertConflictAsync(() => InvokeAsync<long>(new CreateRecallRequest(
            CompanyA, DepartmentA, Day, "Dư tồn", [new RecallLineInput(_serialId, 1)])));

        Assert.Equal("1-20 ISSUED", await SerialsAsync(DepartmentA));
        Assert.Equal((5, 0, 25), await BalanceAsync(DepartmentA));
    }

    [Fact]
    public async Task Stock_in_transit_cannot_be_declared_and_an_open_recall_cannot_take_back_what_was_sold()
    {
        Task<long> RecallAsync() => InvokeAsync<long>(new CreateRecallRequest(
            CompanyA, DepartmentA, Day, "Dư tồn", [new RecallLineInput(_serialId, 10)]));
        Task<bool> ReturnAsync(long recallId, int from, int to, string? shortfall) =>
            InvokeAsync<bool>(new ReturnRecall(recallId, new ReturnRecallRequest(
                DepartmentA, Day, [new RecallReturnLineInput(_serialId, null, Serial(from), Serial(to))], null, shortfall)));

        Assert.True(await ReturnAsync(await RecallAsync(), 1, 10, null));
        await AssertConflictAsync(() => DeclareAsync(CompanyA, DepartmentA, Range(10, 10)));

        var openRecallId = await RecallAsync();
        await DeclareAsync(CompanyA, DepartmentA, Range(20, 20));
        await AssertConflictAsync(() => ReturnAsync(openRecallId, 11, 20, null));
        Assert.True(await ReturnAsync(openRecallId, 11, 19, "Đã bán 1 tờ"));
        Assert.Equal("1-10 IN_TRANSIT,11-19 IN_TRANSIT,20-20 ISSUED", await SerialsAsync(DepartmentA));
    }

    public static TheoryData<long, long, bool> DeclaringUnits => new()
    {
        { CompanyA, DepartmentA, true },
        { Headquarters, DepartmentA, true },
        { DepartmentA, DepartmentA, true },
        { DepartmentA, CompanyA, false },
        { CompanyB, DepartmentA, false },
        { TestIds.Missing, DepartmentA, false },
    };

    [Theory]
    [MemberData(nameof(DeclaringUnits))]
    public async Task Only_the_holder_or_a_unit_above_it_can_declare(long declaring, long holder, bool allowed)
    {
        var serials = holder == CompanyA ? Range(21, 21) : Range(1, 1);
        if (allowed)
        {
            await DeclareAsync(declaring, holder, serials);
            return;
        }

        await AssertConflictAsync(() => DeclareAsync(declaring, holder, serials));
        Assert.Empty(await InvokeAsync<TemporaryDeclaration[]>(new ListTemporaryDeclarations()));
    }

    [Fact]
    public async Task Invalid_lines_name_the_field_and_leave_stock_unchanged()
    {
        async Task InvalidAsync(string field, TemporaryDeclarationLineInput bad)
        {
            var error = await Assert.ThrowsAsync<ValidationException>(() => DeclareAsync(CompanyA, DepartmentA, Range(1, 2), bad));
            Assert.Equal(field, Assert.Single(error.Errors).PropertyName);
        }

        await InvalidAsync("Lines[1].SerialFrom", new(_serialId, null, "XX-0003", "XX-0003"));
        await InvalidAsync("Lines[1].SerialFrom", new(_serialId, 5));
        await InvalidAsync("Lines[1].Quantity", new(_serialId, 5, Serial(3), Serial(4)));
        await InvalidAsync("Lines[1].Quantity", new(_quantityId));
        await InvalidAsync("Lines[1].SerialFrom", new(_quantityId, 1, Serial(3), Serial(3)));
        await InvalidAsync("Lines[1].TemplateId", new(TestIds.Missing, 1));
        await AssertConflictAsync(() => DeclareAsync(CompanyA, DepartmentA, Range(1, 5), Range(5, 6)));
        await AssertConflictAsync(() => DeclareAsync(CompanyA, DepartmentA, Range(1, 2), Range(20, 21)));
        await Assert.ThrowsAsync<ValidationException>(() => DeclareAsync(CompanyA, TestIds.Missing, Range(1, 1)));

        Assert.Equal("1-20 AVAILABLE", await SerialsAsync(DepartmentA));
    }

    [Fact]
    public async Task Only_the_declaring_unit_can_cancel_and_only_once()
    {
        var id = await DeclareAsync(CompanyA, DepartmentA, Range(1, 5));

        await AssertConflictAsync(() => CancelAsync(id, Headquarters));
        await AssertConflictAsync(() => CancelAsync(id, DepartmentA));
        Assert.True(await CancelAsync(id, CompanyA));
        await AssertConflictAsync(() => CancelAsync(id, CompanyA));
        Assert.False(await CancelAsync(TestIds.Missing, CompanyA));

        await DeclareAsync(CompanyA, DepartmentA, Range(1, 5));
        Assert.Equal("1-5 ISSUED,6-20 AVAILABLE", await SerialsAsync(DepartmentA));
    }

    [Fact]
    public async Task A_late_report_can_be_declared_after_the_template_is_retired()
    {
        Assert.True(await InvokeAsync<bool>(new RetireCertificateTemplate(_serialId)));

        await DeclareAsync(CompanyA, DepartmentA, Range(1, 1));

        Assert.Equal("1-1 ISSUED,2-20 AVAILABLE", await SerialsAsync(DepartmentA));
    }

    [Fact]
    public async Task Finding_a_serial_shows_its_holder_and_status_across_units_and_templates()
    {
        Assert.True(await InvokeAsync<bool>(new RetireCertificateTemplate(_serialId)));
        var otherId = await TemplateAsync("SERIALIZED", _serialSchemaId);
        await InvokeAsync<long>(new RecordStockReceiptRequest(CompanyB, Day, null,
            [new StockReceiptLineInput(otherId, 10, _unitId, 1000m, await _database.AddPrintBatchAsync(otherId, 10, Serial(1), Serial(10)), Serial(1), Serial(10))]));
        var id = await DeclareAsync(CompanyA, DepartmentA, Range(5, 6));

        var matches = await InvokeAsync<SerialMatch[]>(new FindSerial($" {Serial(5)} "));
        Assert.Equal(
            [(_serialId, DepartmentA, "ISSUED", (long?)id), (otherId, CompanyB, "AVAILABLE", null)],
            matches.Select(m => (m.Holding.TemplateId, m.Holding.CustodianId, m.Holding.Status, m.Declaration?.Id)).ToArray());
        Assert.Equal(Headquarters, Assert.Single(await InvokeAsync<SerialMatch[]>(new FindSerial(Serial(41)))).Holding.CustodianId);

        foreach (var unknown in new[] { Serial(101), "TD-5", "5", "" })
        {
            Assert.Empty(await InvokeAsync<SerialMatch[]>(new FindSerial(unknown)));
        }
    }

    [Fact]
    public async Task Stock_cannot_be_declared_sold_before_the_unit_held_it()
    {
        var arrival = new DateOnly(2026, 12, 10);
        var beforeArrival = arrival.AddDays(-1);

        await AssertConflictAsync(() => DeclareOnAsync(beforeArrival, Range(1, 1)));
        await AssertConflictAsync(() => DeclareOnAsync(beforeArrival, new TemporaryDeclarationLineInput(_quantityId, 1)));
        await AssertConflictAsync(() => DeclareByHolderAsync(Headquarters, beforeArrival, new TemporaryDeclarationLineInput(_quantityId, 1)));
        Assert.Equal("1-20 AVAILABLE", await SerialsAsync(DepartmentA));
        Assert.Equal((30, 0, 0), await BalanceAsync(DepartmentA));

        await DeclareOnAsync(arrival, Range(1, 1), new(_quantityId, 1));
        Assert.Empty(await ClosingAsync(beforeArrival));
        Assert.Equal(new[] { 19L, 29L }, await ClosingAsync(arrival));
    }

    [Fact]
    public async Task A_backdated_sale_cannot_use_stock_that_replaced_what_was_sold_in_between()
    {
        await DeclareAsync(CompanyA, DepartmentA, new TemporaryDeclarationLineInput(_quantityId, 25));
        await TransferAsync(CompanyA, DepartmentA, 21, 22, 20, new DateTimeOffset(2026, 12, 13, 2, 0, 0, TimeSpan.Zero));
        var arrival = new DateOnly(2026, 12, 10);

        var error = await AssertConflictAsync(
            () => DeclareOnAsync(arrival, new(_quantityId, 3), new(_quantityId, 3)));
        Assert.Equal(
            "Line 1: 6 declared as sold on 10/12/2026, but the stock records since that day only cover 5. Check the issue date.",
            error.Message);

        await DeclareOnAsync(arrival, new TemporaryDeclarationLineInput(_quantityId, 5));
        Assert.Equal(new[] { 20L, 25L }, await ClosingAsync(arrival));
        Assert.Equal(new[] { 20L }, await ClosingAsync(new DateOnly(2026, 12, 12)));
        await DeclareOnAsync(new DateOnly(2026, 12, 13), new TemporaryDeclarationLineInput(_quantityId, 20));
    }

    private static string Serial(int sequence) => $"TD-{sequence:0000}";

    private TemporaryDeclarationLineInput Range(int from, int to) => new(_serialId, null, Serial(from), Serial(to));

    private static Task<CustodyConflictException> AssertConflictAsync(Func<Task> action) =>
        Assert.ThrowsAsync<CustodyConflictException>(action);

    private string NextCode() => $"T-{++_codes}";

    private async Task<T> InvokeAsync<T>(object message)
    {
        await using var scope = _database.CreateScope();
        return await scope.InvokeAsync<T>(message);
    }

    private Task<long> TemplateAsync(string trackingMode, long? schemaId) =>
        InvokeAsync<long>(new CreateCertificateTemplateRequest(
            NextCode(), 1, "Declaration template", "QD-TD", new DateOnly(2026, 12, 1), "HQ_SHARED",
            _unitId, _unitId, trackingMode, 1, "BLANK", schemaId));

    private async Task TransferAsync(
        long from, long to, int serialFrom, int serialTo, int quantity, DateTimeOffset? confirmedAt = null)
    {
        var id = await InvokeAsync<long>(new CreateAllocationRequest(from, to, Day, null,
        [
            new AllocationLineInput(_serialId, 1, _unitId, Serial(serialFrom), Serial(serialTo)),
            new AllocationLineInput(_quantityId, quantity, _unitId),
        ]));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(id, to)));
        await using var db = _database.CreateCustodyContext();
        await db.Allocations.Where(a => a.Id == id)
            .ExecuteUpdateAsync(a => a.SetProperty(x => x.ConfirmedAt, confirmedAt ?? ArrivedAt));
    }

    private Task<long> DeclareAsync(long declaring, long holder, params TemporaryDeclarationLineInput[] lines) =>
        InvokeAsync<long>(new RecordTemporaryDeclarationRequest(declaring, holder, IssuedAt, IssuanceSource.Phone, lines));

    private Task<long> DeclareOnAsync(DateOnly day, params TemporaryDeclarationLineInput[] lines) =>
        DeclareByHolderAsync(DepartmentA, day, lines);

    private Task<long> DeclareByHolderAsync(long holder, DateOnly day, params TemporaryDeclarationLineInput[] lines) =>
        InvokeAsync<long>(new RecordTemporaryDeclarationRequest(
            holder, holder, new DateTimeOffset(day.ToDateTime(new TimeOnly(12, 0)), TimeSpan.FromHours(7)),
            IssuanceSource.Phone, lines));

    private async Task<long[]> ClosingAsync(DateOnly day) =>
        [.. (await InvokeAsync<UsageReport>(new GetUsageReport(DepartmentA, day, day))).Rows
            .Where(r => r.CustodianId == DepartmentA)
            .Select(r => r.Closing)];

    private Task<bool> CancelAsync(long id, long custodianId) =>
        InvokeAsync<bool>(new CancelTemporaryDeclaration(id, custodianId, "Nhầm số"));

    private async Task<TemporaryDeclaration> GetAsync(long id) =>
        (await InvokeAsync<TemporaryDeclaration?>(new GetTemporaryDeclaration(id)))!;

    private async Task<string> SerialsAsync(long custodianId) => string.Join(",",
        (await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId)))
            .SerialHoldings.Select(h => $"{h.SeqFrom}-{h.SeqTo} {h.Status}"));

    private async Task<(int Available, int InTransit, int Issued)> BalanceAsync(long custodianId)
    {
        var balance = Assert.Single(
            (await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId))).QuantityBalances,
            b => b.TemplateId == _quantityId);
        return (balance.AvailableQuantity, balance.InTransitQuantity, balance.IssuedQuantity);
    }
}

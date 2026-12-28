using FluentValidation;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class AllocationAdjustmentTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);

    private ModuleTestDatabase _database = null!;
    private long _unitId;
    private long _serialId;
    private long _quantityId;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Tờ" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "AJ-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, schema);
        _unitId = unit.Id;
        _serialId = await TemplateAsync("AJ-S", schema.Id);
        _quantityId = await TemplateAsync("AJ-Q", null);
        await InvokeAsync<long>(new RecordStockReceiptRequest(Headquarters, Day, null,
        [
            new StockReceiptLineInput(_serialId, 30, _unitId, 1000m, await _database.AddPrintBatchAsync(_serialId, 30, Serial(1), Serial(30)), Serial(1), Serial(30)),
            new StockReceiptLineInput(_quantityId, 100, _unitId, 1000m, await _database.AddPrintBatchAsync(_quantityId, 100)),
        ]));
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Adjustment_moves_the_reserved_stock_and_keeps_what_the_allocation_said_before()
    {
        var id = await AllocateAsync(Serials(11, 20), Units(90));

        await AdjustAsync(id, CompanyB, "Giao thực tế khác", Serials(16, 25), Units(95));
        Assert.Equal("1-15 AVAILABLE,16-25 IN_TRANSIT,26-30 AVAILABLE", await SerialsAsync(Headquarters));
        Assert.Equal((5, 95), await BalanceAsync(Headquarters));

        await AdjustAsync(id, CompanyB, "Bỏ mẫu theo số lượng", Serials(1, 30));
        Assert.Equal("1-30 IN_TRANSIT", await SerialsAsync(Headquarters));
        Assert.Equal((100, 0), await BalanceAsync(Headquarters));

        var allocation = (await InvokeAsync<Allocation?>(new GetAllocation(id)))!;
        Assert.Equal((CompanyB, "DL-NEW", 30), (allocation.ToCustodianId, allocation.ReceivingAgentCode, Assert.Single(allocation.Lines).SerialCount));
        Assert.Equal(["Giao thực tế khác", "Bỏ mẫu theo số lượng"], allocation.Adjustments.Select(a => a.Reason));
        Assert.All(allocation.Adjustments, a => Assert.Equal("system", a.AdjustedBy));
        Assert.Equal([(CompanyA, "DL-OLD"), (CompanyB, "DL-NEW")],
            allocation.Adjustments.Select(a => (a.PreviousToCustodianId, a.PreviousReceivingAgentCode)));
        Assert.Equal(
            [(_serialId, 10, Serial(11), Serial(20)), (_quantityId, 90, null, null)],
            allocation.Adjustments[0].PreviousLines.Select(l => (l.TemplateId, l.Quantity, l.SerialFrom, l.SerialTo)));

        await Assert.ThrowsAsync<CustodyConflictException>(() => InvokeAsync<bool>(new ConfirmAllocationReceipt(id, CompanyA)));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(id, CompanyB, ExpectedAdjustments: 2)));
        Assert.Equal("1-30 AVAILABLE", await SerialsAsync(CompanyB));
        await Assert.ThrowsAsync<CustodyConflictException>(() => AdjustAsync(id, CompanyB, "Quá muộn", Serials(1, 10)));
    }

    [Fact]
    public async Task Refused_adjustments_change_nothing()
    {
        await InvokeAsync<long>(new CreateAllocationRequest(Headquarters, CompanyB, Day, null, [Serials(1, 5)]));
        var id = await AllocateAsync(Serials(11, 20), Units(90));

        async Task<string> ConflictAsync(AdjustAllocationRequest request) =>
            (await Assert.ThrowsAsync<CustodyConflictException>(() => InvokeAsync<bool>(new AdjustAllocation(id, request)))).Message;
        async Task<string> InvalidAsync(AdjustAllocationRequest request) => Assert.Single((await Assert.ThrowsAsync<ValidationException>(
            () => InvokeAsync<bool>(new AdjustAllocation(id, request)))).Errors).PropertyName;

        await ConflictAsync(new(CompanyA, CompanyB, "x", [Units(1)]));
        await ConflictAsync(new(Headquarters, DepartmentA, "x", [Units(1)]));
        await ConflictAsync(new(Headquarters, CompanyA, "x", [Serials(1, 10), Serials(10, 12)]));
        Assert.Equal("Line 2: 101 needed, but only 100 available.", await ConflictAsync(new(Headquarters, CompanyA, "x", [Serials(11, 20), Units(101)])));
        Assert.StartsWith("Line 1: serials AJ-0005", await ConflictAsync(new(Headquarters, CompanyA, "x", [Serials(5, 14)])));
        Assert.Equal("Reason", await InvalidAsync(new(Headquarters, CompanyA, " ", [Units(1)])));
        Assert.Equal("Lines", await InvalidAsync(new(Headquarters, CompanyA, "x", [])));
        Assert.Equal("ToCustodianId", await InvalidAsync(new(Headquarters, TestIds.Missing, "x", [Units(1)])));
        Assert.False(await InvokeAsync<bool>(new AdjustAllocation(TestIds.Missing, new(Headquarters, CompanyA, "x", [Units(1)]))));

        Assert.Equal("1-5 IN_TRANSIT,6-10 AVAILABLE,11-20 IN_TRANSIT,21-30 AVAILABLE", await SerialsAsync(Headquarters));
        Assert.Equal((10, 90), await BalanceAsync(Headquarters));
        var allocation = (await InvokeAsync<Allocation?>(new GetAllocation(id)))!;
        Assert.Equal((CompanyA, 2, 0), (allocation.ToCustodianId, allocation.Lines.Count, allocation.Adjustments.Count));
    }

    [Fact]
    public async Task Retired_template_can_be_corrected_but_not_added()
    {
        var id = await AllocateAsync(Serials(11, 20));
        Assert.True(await InvokeAsync<bool>(new RetireCertificateTemplate(_serialId)));
        Assert.True(await InvokeAsync<bool>(new RetireCertificateTemplate(_quantityId)));

        await Assert.ThrowsAsync<CustodyConflictException>(() => AdjustAsync(id, CompanyA, "Thêm mẫu", Serials(11, 20), Units(1)));
        await AdjustAsync(id, CompanyA, "Giao thiếu", Serials(11, 15));
        Assert.Equal("1-10 AVAILABLE,11-15 IN_TRANSIT,16-30 AVAILABLE", await SerialsAsync(Headquarters));
    }

    private static string Serial(int sequence) => $"AJ-{sequence:0000}";

    private AllocationLineInput Serials(int from, int to) =>
        new(_serialId, to - from + 1, _unitId, Serial(from), Serial(to));

    private AllocationLineInput Units(int quantity) => new(_quantityId, quantity, _unitId);

    private Task<long> AllocateAsync(params AllocationLineInput[] lines) =>
        InvokeAsync<long>(new CreateAllocationRequest(Headquarters, CompanyA, Day, null, lines, "DL-OLD"));

    private async Task AdjustAsync(long id, long to, string reason, params AllocationLineInput[] lines) =>
        Assert.True(await InvokeAsync<bool>(new AdjustAllocation(id, new(Headquarters, to, reason, lines, "DL-NEW"))));

    private Task<long> TemplateAsync(string code, long? schemaId) => InvokeAsync<long>(new CreateCertificateTemplateRequest(
        Code: code,
        Version: 1,
        Name: "Adjustment template",
        PromulgationDecision: "QD-AJ",
        ApprovedAt: new DateOnly(2026, 12, 1),
        OwnershipScope: "HQ_SHARED",
        DistributionUnitId: _unitId,
        ManagementUnitId: _unitId,
        TrackingMode: schemaId is null ? "QUANTITY" : "SERIALIZED",
        PlyCount: 1,
        ContentMode: "BLANK",
        SerialSchemaId: schemaId));

    private async Task<T> InvokeAsync<T>(object message)
    {
        await using var scope = _database.CreateScope();
        return await scope.InvokeAsync<T>(message);
    }

    private async Task<string> SerialsAsync(long custodianId) => string.Join(",",
        (await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId)))
            .SerialHoldings.OrderBy(h => h.SeqFrom).Select(h => $"{h.SeqFrom}-{h.SeqTo} {h.Status}"));

    private async Task<(int Available, int InTransit)> BalanceAsync(long custodianId)
    {
        var balance = Assert.Single((await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId))).QuantityBalances);
        return (balance.AvailableQuantity, balance.InTransitQuantity);
    }
}

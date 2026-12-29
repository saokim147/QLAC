using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class LossReportTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);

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
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "LR-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, schema);
        (_unitId, _serialSchemaId) = (unit.Id, schema.Id);
        _serialId = await TemplateAsync("SERIALIZED", _serialSchemaId);
        _quantityId = await TemplateAsync("QUANTITY", null);

        await InvokeAsync<long>(new RecordStockReceiptRequest(Headquarters, Day, null,
        [
            new StockReceiptLineInput(_serialId, 100, _unitId, 1000m, await _database.AddPrintBatchAsync(_serialId, 100, Serial(1), Serial(100)), Serial(1), Serial(100)),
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
    public async Task Approved_loss_and_damage_leave_the_stock_for_good_and_show_in_the_report()
    {
        var lost = await ReportAsync(LossReportKind.Lost, Headquarters, Range(10, 19), new(_quantityId, 7));
        var damaged = await ReportAsync(LossReportKind.Damaged, Headquarters, Range(1, 2), new(_quantityId, 3));
        Assert.Equal("1-100 AVAILABLE", await SerialsAsync(Headquarters));

        Assert.True(await ApproveAsync(lost, Headquarters));
        Assert.True(await ApproveAsync(damaged, Headquarters));

        Assert.Equal("1-2 DAMAGED,3-9 AVAILABLE,10-19 LOST,20-100 AVAILABLE", await SerialsAsync(Headquarters));
        var balance = Assert.Single((await StockAsync(Headquarters)).QuantityBalances);
        Assert.Equal((90, 7, 3), (balance.AvailableQuantity, balance.LostQuantity, balance.DamagedQuantity));

        var today = VietnamTime.Today;
        var report = await InvokeAsync<UsageReport>(new GetUsageReport(Headquarters, today, today));
        var serialRow = report.Rows.Single(r => r.CustodianId == Headquarters && r.TemplateId == _serialId);
        Assert.Equal((10, 2, 88), (serialRow.Lost, serialRow.Damaged, serialRow.Closing));

        await AssertConflictAsync(() => ReportAsync(LossReportKind.Damaged, Headquarters, Range(10, 10)));
        await AssertConflictAsync(() => ApproveAsync(lost, Headquarters));
    }

    [Fact]
    public async Task Approval_fails_when_the_stock_has_moved_on_and_rejection_changes_nothing()
    {
        var first = await ReportAsync(LossReportKind.Lost, Headquarters, Range(1, 5));
        var second = await ReportAsync(LossReportKind.Lost, Headquarters, Range(5, 8));
        Assert.True(await ApproveAsync(first, Headquarters));

        await AssertConflictAsync(() => ApproveAsync(second, Headquarters));
        Assert.True(await InvokeAsync<bool>(new RejectLossReport(second, Headquarters, "Trùng")));

        Assert.Equal("1-5 LOST,6-100 AVAILABLE", await SerialsAsync(Headquarters));
        var rejected = await InvokeAsync<LossReport?>(new GetLossReport(second));
        Assert.Equal((LossReportStatus.Rejected, "Trùng"), (rejected!.Status, rejected.RejectionReason));
    }

    [Fact]
    public async Task Only_the_units_own_keeper_reports_and_only_the_direct_superior_decides()
    {
        await TransferAsync(Headquarters, CompanyA, 1, 40, 30);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => InvokeAsync<long>(
            Report(LossReportKind.Lost, CompanyA, [Range(1, 1)]), TestActors.CompanyBOperator));
        var id = await InvokeAsync<long>(Report(LossReportKind.Lost, CompanyA, [Range(1, 1)]), TestActors.CompanyAOperator);

        await AssertConflictAsync(() => ApproveAsync(id, CompanyA, TestActors.CompanyAOperator));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => ApproveAsync(id, Headquarters, TestActors.CompanyAOperator));
        Assert.True(await ApproveAsync(id, Headquarters));
        Assert.Equal("1-1 LOST,2-40 AVAILABLE", await SerialsAsync(CompanyA));

        var atHeadquarters = await ReportAsync(LossReportKind.Damaged, Headquarters, Range(50, 50));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => ApproveAsync(
            atHeadquarters, Headquarters, TestActors.CompanyAOperator with { AllowedCustodianIds = new HashSet<long> { Headquarters } }));
    }

    [Fact]
    public async Task A_report_cannot_ask_for_more_than_the_unit_holds()
    {
        await AssertConflictAsync(() => ReportAsync(LossReportKind.Lost, Headquarters, Range(101, 101)));
        await AssertConflictAsync(() => ReportAsync(LossReportKind.Lost, Headquarters, new LossReportLineInput(_quantityId, 101)));
        await Assert.ThrowsAsync<ValidationException>(() => ReportAsync("STOLEN", Headquarters, Range(1, 1)));
    }

    [Fact]
    public async Task Stock_held_by_an_agent_can_be_reported_and_leaves_the_agent()
    {
        await TransferAsync(Headquarters, CompanyA, 1, 40, 30);
        var agentId = await InvokeAsync<long>(new RegisterRetailAgentRequest(
            "LR-DL", "An", CompanyA, new AgencyContractInput("LR-HD", Day.AddDays(-30))));
        await InvokeAsync<long>(new RecordAgentTransferRequest(AgentTransferDirection.ToAgent, CompanyA, agentId, Day,
            [new AgentTransferLineInput(_serialId, null, Serial(1), Serial(10)), new AgentTransferLineInput(_quantityId, 20)]));

        var id = await InvokeAsync<long>(
            Report(LossReportKind.Lost, CompanyA, [Range(3, 4), new(_quantityId, 5)]) with { RetailAgentId = agentId });
        Assert.True(await ApproveAsync(id, Headquarters));

        Assert.Equal("1-2 WITH_AGENT,3-4 LOST,5-10 WITH_AGENT,11-40 AVAILABLE", await SerialsAsync(CompanyA));
        var stock = await StockAsync(CompanyA);
        Assert.Equal(15, Assert.Single(stock.AgentBalances).HeldQuantity);
        var balance = Assert.Single(stock.QuantityBalances);
        Assert.Equal((10, 5), (balance.AvailableQuantity, balance.LostQuantity));
    }

    private static string Serial(int number) => $"LR-{number:D4}";

    private LossReportLineInput Range(int from, int to) => new(_serialId, null, Serial(from), Serial(to));

    private static RecordLossReportRequest Report(string kind, long custodianId, LossReportLineInput[] lines) =>
        new(kind, custodianId, Day, "Kiểm kho phát hiện", lines);

    private Task<long> ReportAsync(string kind, long custodianId, params LossReportLineInput[] lines) =>
        InvokeAsync<long>(Report(kind, custodianId, lines));

    private Task<bool> ApproveAsync(long id, long actingCustodianId, ActorContext? actor = null) =>
        InvokeAsync<bool>(new ApproveLossReport(id, actingCustodianId), actor);

    private async Task TransferAsync(long from, long to, int serialFrom, int serialTo, int quantity)
    {
        var id = await InvokeAsync<long>(new CreateAllocationRequest(from, to, Day, null,
        [
            new AllocationLineInput(_serialId, serialTo - serialFrom + 1, _unitId, Serial(serialFrom), Serial(serialTo)),
            new AllocationLineInput(_quantityId, quantity, _unitId),
        ]));
        await InvokeAsync<bool>(new ConfirmAllocationReceipt(id, to, "keeper"));
    }

    private async Task<long> TemplateAsync(string trackingMode, long? serialSchemaId) =>
        await InvokeAsync<long>(new CreateCertificateTemplateRequest(
            $"LR-{++_codes}", 1, "Loss template", "QD-LR", new DateOnly(2026, 12, 1), "HQ_SHARED",
            _unitId, _unitId, trackingMode, 1, "BLANK", serialSchemaId));

    private Task<CustodianStock> StockAsync(long custodianId) =>
        InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId));

    private async Task<string> SerialsAsync(long custodianId) =>
        string.Join(",", (await StockAsync(custodianId)).SerialHoldings
            .OrderBy(h => h.SeqFrom)
            .Select(h => $"{h.SeqFrom}-{h.SeqTo} {h.Status}"));

    private static Task AssertConflictAsync(Func<Task> action) => Assert.ThrowsAsync<CustodyConflictException>(action);

    private async Task<T> InvokeAsync<T>(object message, ActorContext? actor = null)
    {
        await using var scope = _database.CreateScope(actor);
        return await scope.InvokeAsync<T>(message);
    }
}

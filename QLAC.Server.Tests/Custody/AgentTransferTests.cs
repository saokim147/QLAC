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

public class AgentTransferTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = VietnamTime.Today.AddDays(-5);
    private static readonly DateTimeOffset IssuedAt = DateTimeOffset.UtcNow.AddDays(-1);

    private ModuleTestDatabase _database = null!;
    private long _unitId;
    private long _serialSchemaId;
    private long _serialId;
    private long _quantityId;
    private long _agentId;
    private long _otherAgentId;
    private int _codes;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Tờ" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "AT-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, schema);
        (_unitId, _serialSchemaId) = (unit.Id, schema.Id);
        _serialId = await TemplateAsync("SERIALIZED", _serialSchemaId);
        _quantityId = await TemplateAsync("QUANTITY", null);
        await InvokeAsync<long>(new RecordStockReceiptRequest(CompanyA, Day, null,
        [
            new StockReceiptLineInput(_serialId, 20, _unitId, 1000m, await _database.AddPrintBatchAsync(_serialId, 20, Serial(1), Serial(20)), Serial(1), Serial(20)),
            new StockReceiptLineInput(_quantityId, 30, _unitId, 1000m, await _database.AddPrintBatchAsync(_quantityId, 30)),
        ]));
        _agentId = await AgentAsync(CompanyA);
        _otherAgentId = await AgentAsync(CompanyA);
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Handed_out_stock_is_tracked_per_agent_and_what_is_unsold_comes_back()
    {
        var id = await HandOutAsync(_agentId, Range(1, 5), new(_quantityId, 12));
        await HandOutAsync(_agentId, Range(6, 10));
        await HandOutAsync(_otherAgentId, Range(11, 12), new(_quantityId, 3));

        Assert.Equal($"1-10 WITH_AGENT {_agentId},11-12 WITH_AGENT {_otherAgentId},13-20 AVAILABLE ", await SerialsAsync());
        Assert.Equal((15, 0), await BalanceAsync());
        Assert.Equal([(_agentId, 12), (_otherAgentId, 3)], await HeldAsync());
        Assert.Equal([_agentId, _otherAgentId], (await StockAsync()).Agents.Select(a => a.Id).Order().ToArray());
        var slip = (await InvokeAsync<AgentTransfer?>(new GetAgentTransfer(id)))!;
        Assert.Equal(("TO_AGENT", "system", _agentId), (slip.Direction, slip.RecordedBy, slip.RetailAgent!.Id));
        Assert.Equal([5, 12], slip.Lines.Select(l => l.Quantity).ToArray());

        await TakeBackAsync(_agentId, Range(4, 7), new(_quantityId, 12));

        Assert.Equal(
            $"1-3 WITH_AGENT {_agentId},4-7 AVAILABLE ,8-10 WITH_AGENT {_agentId},11-12 WITH_AGENT {_otherAgentId},13-20 AVAILABLE ",
            await SerialsAsync());
        Assert.Equal((27, 0), await BalanceAsync());
        Assert.Equal([(_otherAgentId, 3)], await HeldAsync());
        Assert.Equal(3, (await InvokeAsync<AgentTransfer[]>(new ListAgentTransfers(CompanyA, _agentId))).Length);
    }

    [Fact]
    public async Task Certificates_an_agent_sold_are_issued_and_cancelling_returns_them_to_the_agent()
    {
        await HandOutAsync(_agentId, Range(1, 10), new(_quantityId, 12));

        var id = await DeclareAsync(_agentId, Range(3, 4), new(_quantityId, 5));

        Assert.Equal(
            $"1-2 WITH_AGENT {_agentId},3-4 ISSUED {_agentId},5-10 WITH_AGENT {_agentId},11-20 AVAILABLE ", await SerialsAsync());
        Assert.Equal((18, 5), await BalanceAsync());
        Assert.Equal([(_agentId, 7)], await HeldAsync());
        Assert.Equal(_agentId, (await InvokeAsync<TemporaryDeclaration?>(new GetTemporaryDeclaration(id)))!.RetailAgent!.Id);
        var match = Assert.Single(await InvokeAsync<SerialMatch[]>(new FindSerial(Serial(1))));
        Assert.Equal(("WITH_AGENT", _agentId), (match.Holding.Status, match.Agent!.Id));

        Assert.True(await InvokeAsync<bool>(new CancelTemporaryDeclaration(id, CompanyA, "Nhầm số")));

        Assert.Equal($"1-10 WITH_AGENT {_agentId},11-20 AVAILABLE ", await SerialsAsync());
        Assert.Equal((18, 0), await BalanceAsync());
        Assert.Equal([(_agentId, 12)], await HeldAsync());
    }

    [Fact]
    public async Task Stock_with_an_agent_cannot_be_used_by_anyone_else()
    {
        await HandOutAsync(_agentId, Range(1, 10), new(_quantityId, 25));

        await AssertConflictAsync(() => HandOutAsync(_otherAgentId, Range(10, 11)));
        await AssertConflictAsync(() => HandOutAsync(_otherAgentId, new AgentTransferLineInput(_quantityId, 6)));
        await AssertConflictAsync(() => TakeBackAsync(_otherAgentId, Range(1, 1)));
        await AssertConflictAsync(() => TakeBackAsync(_agentId, Range(10, 11)));
        await AssertConflictAsync(() => TakeBackAsync(_agentId, new AgentTransferLineInput(_quantityId, 26)));
        await AssertConflictAsync(() => TakeBackAsync(_otherAgentId, new AgentTransferLineInput(_quantityId, 1)));
        await AssertConflictAsync(() => DeclareAsync(null, Declared(1, 1)));
        await AssertConflictAsync(() => DeclareAsync(_otherAgentId, Declared(1, 1)));
        await AssertConflictAsync(() => DeclareAsync(_agentId, Declared(11, 11)));
        await AssertConflictAsync(() => InvokeAsync<long>(new CreateAllocationRequest(
            CompanyA, DepartmentA, Day, null, [new AllocationLineInput(_serialId, 1, _unitId, Serial(1), Serial(1))])));
        await AssertConflictAsync(() => InvokeAsync<long>(new CreateRecallRequest(
            Headquarters, CompanyA, Day, "Dư tồn", [new RecallLineInput(_serialId, 11)])));

        Assert.Equal($"1-10 WITH_AGENT {_agentId},11-20 AVAILABLE ", await SerialsAsync());
        Assert.Equal((5, 0), await BalanceAsync());
        Assert.Equal([(_agentId, 25)], await HeldAsync());
    }

    [Theory]
    [InlineData(-10, null, null, true)]
    [InlineData(-5, -5, null, true)]
    [InlineData(-4, null, null, false)]
    [InlineData(-10, -6, null, false)]
    [InlineData(-10, null, -5, false)]
    [InlineData(null, null, null, false)]
    public async Task Handing_out_needs_a_contract_in_force_on_that_day(int? startsIn, int? endsIn, int? terminatedIn, bool allowed)
    {
        DateOnly In(int days) => VietnamTime.Today.AddDays(days);
        var agentId = await InvokeAsync<long>(new RegisterRetailAgentRequest(NextCode(), "An", CompanyA, startsIn is null
            ? null
            : new AgencyContractInput(NextCode(), In(startsIn.Value), endsIn is { } end ? In(end) : null)));
        if (terminatedIn is { } termination)
        {
            var agents = await InvokeAsync<QLAC.BuildingBlocks.Pagination.PagedList<RetailAgentView>>(new ListRetailAgents());
            var contract = Assert.Single(agents.Items.Single(a => a.Id == agentId).Contracts);
            await InvokeAsync<bool>(new TerminateAgencyContract(agentId, contract.Id, In(termination), "Nghỉ bán"));
        }

        if (allowed)
        {
            await HandOutAsync(agentId, Range(1, 1));
        }
        else
        {
            await AssertConflictAsync(() => HandOutAsync(agentId, Range(1, 1)));
        }
    }

    [Fact]
    public async Task A_former_agent_can_still_report_sales_and_return_stock()
    {
        await HandOutAsync(_agentId, Range(1, 10));
        var agents = await InvokeAsync<QLAC.BuildingBlocks.Pagination.PagedList<RetailAgentView>>(new ListRetailAgents());
        var contract = Assert.Single(agents.Items.Single(a => a.Id == _agentId).Contracts);
        await InvokeAsync<bool>(new TerminateAgencyContract(_agentId, contract.Id, VietnamTime.Today, "Nghỉ bán"));
        Assert.True(await InvokeAsync<bool>(new RetireCertificateTemplate(_serialId)));

        await DeclareAsync(_agentId, Declared(1, 4));
        await TakeBackAsync(_agentId, Range(5, 10));

        Assert.Equal($"1-4 ISSUED {_agentId},5-20 AVAILABLE ", await SerialsAsync());
        await AssertConflictAsync(() => HandOutAsync(_otherAgentId, Range(5, 5)));
    }

    [Fact]
    public async Task An_agent_belongs_to_one_unit_and_cannot_move_while_holding_stock()
    {
        var elsewhere = await AgentAsync(DepartmentA);
        await AssertConflictAsync(() => HandOutAsync(elsewhere, Range(1, 1)));

        await HandOutAsync(_agentId, new AgentTransferLineInput(_quantityId, 1));
        await AssertConflictAsync(() => InvokeAsync<bool>(new UpdateRetailAgent(_agentId, "An", DepartmentA)));
        Assert.True(await InvokeAsync<bool>(new UpdateRetailAgent(_agentId, "An mới", CompanyA)));
        await TakeBackAsync(_agentId, new AgentTransferLineInput(_quantityId, 1));
        await HandOutAsync(_agentId, Range(1, 1));
        await AssertConflictAsync(() => InvokeAsync<bool>(new UpdateRetailAgent(_agentId, "An", DepartmentA)));
        await DeclareAsync(_agentId, Declared(1, 1));
        Assert.True(await InvokeAsync<bool>(new UpdateRetailAgent(_agentId, "An", DepartmentA)));
    }

    [Fact]
    public async Task The_usage_report_keeps_unsold_stock_with_agents_in_the_units_stock()
    {
        await HandOutAsync(_agentId, Range(1, 10));
        await DeclareAsync(_agentId, Declared(1, 4));

        var report = await InvokeAsync<UsageReport>(new GetUsageReport(CompanyA, Day, VietnamTime.Today));

        var row = Assert.Single(report.Rows, r => r.TemplateId == _serialId);
        Assert.Equal((20, 0, 4, 16), (row.Received, row.AllocatedDown, row.Issued, row.Closing));
    }

    [Fact]
    public async Task Invalid_slips_name_the_field_and_leave_stock_unchanged()
    {
        async Task InvalidAsync(string field, Func<Task> action) =>
            Assert.Equal(field, Assert.Single((await Assert.ThrowsAsync<ValidationException>(action)).Errors).PropertyName);

        await InvalidAsync("Lines[1].SerialFrom", () => HandOutAsync(_agentId, Range(1, 2), new(_serialId, 5)));
        await InvalidAsync("Lines[0].Quantity", () => HandOutAsync(_agentId, new AgentTransferLineInput(_quantityId)));
        await InvalidAsync("Lines[0].TemplateId", () => HandOutAsync(_agentId, new AgentTransferLineInput(TestIds.Missing, 1)));
        await InvalidAsync("RetailAgentId", () => HandOutAsync(TestIds.Missing, Range(1, 1)));
        await InvalidAsync("RetailAgentId", () => DeclareAsync(TestIds.Missing, Declared(1, 1)));
        await InvalidAsync("Direction", () => InvokeAsync<long>(new RecordAgentTransferRequest(
            "SIDEWAYS", CompanyA, _agentId, Day, [Range(1, 1)])));
        await InvalidAsync("TransferredOn", () => InvokeAsync<long>(new RecordAgentTransferRequest(
            AgentTransferDirection.ToAgent, CompanyA, _agentId, VietnamTime.Today.AddDays(1), [Range(1, 1)])));
        await AssertConflictAsync(() => HandOutAsync(_agentId, Range(1, 5), Range(5, 6)));
        await AssertConflictAsync(() => HandOutAsync(_agentId, Range(1, 5), Range(20, 21)));

        Assert.Equal("1-20 AVAILABLE ", await SerialsAsync());
        Assert.Empty(await InvokeAsync<AgentTransfer[]>(new ListAgentTransfers()));
    }

    private static string Serial(int sequence) => $"AT-{sequence:0000}";

    private AgentTransferLineInput Range(int from, int to) => new(_serialId, null, Serial(from), Serial(to));

    private TemporaryDeclarationLineInput Declared(int from, int to) => new(_serialId, null, Serial(from), Serial(to));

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
            NextCode(), 1, "Agent template", "QD-AT", new DateOnly(2026, 12, 1), "HQ_SHARED",
            _unitId, _unitId, trackingMode, 1, "BLANK", schemaId));

    private Task<long> AgentAsync(long custodianId) =>
        InvokeAsync<long>(new RegisterRetailAgentRequest(
            NextCode(), "An", custodianId, new AgencyContractInput(NextCode(), Day.AddDays(-30))));

    private Task<long> HandOutAsync(long agentId, params AgentTransferLineInput[] lines) =>
        InvokeAsync<long>(new RecordAgentTransferRequest(AgentTransferDirection.ToAgent, CompanyA, agentId, Day, lines));

    private Task<long> TakeBackAsync(long agentId, params AgentTransferLineInput[] lines) =>
        InvokeAsync<long>(new RecordAgentTransferRequest(AgentTransferDirection.FromAgent, CompanyA, agentId, Day, lines));

    private Task<long> DeclareAsync(long? agentId, params TemporaryDeclarationLineInput[] lines) =>
        InvokeAsync<long>(new RecordTemporaryDeclarationRequest(CompanyA, CompanyA, IssuedAt, IssuanceSource.Phone, lines, agentId));

    private Task<long> DeclareAsync(long agentId, AgentTransferLineInput serials, TemporaryDeclarationLineInput units) =>
        DeclareAsync((long?)agentId, new TemporaryDeclarationLineInput(_serialId, null, serials.SerialFrom, serials.SerialTo), units);

    private Task<CustodianStock> StockAsync() => InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA));

    private async Task<string> SerialsAsync() => string.Join(",",
        (await StockAsync()).SerialHoldings.Select(h => $"{h.SeqFrom}-{h.SeqTo} {h.Status} {h.RetailAgentId}"));

    private async Task<(int Available, int Issued)> BalanceAsync()
    {
        var balance = Assert.Single((await StockAsync()).QuantityBalances, b => b.TemplateId == _quantityId);
        return (balance.AvailableQuantity, balance.IssuedQuantity);
    }

    private async Task<(long, int)[]> HeldAsync() =>
        [.. (await StockAsync()).AgentBalances.Select(b => (b.RetailAgentId, b.HeldQuantity))];
}

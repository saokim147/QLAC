using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Queries;
using QLAC.Server.Tests.TypedClient;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class CustodyConcurrencyTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private const string ConcurrencyMessage = "Stock was changed by another request. Reload and try again.";

    private PostgresTestDatabase _testDb = null!;
    private HttpClient _http = null!;
    private CatalogApiClient _catalog = null!;
    private CustodyApiClient _custody = null!;
    private long _unitId;
    private long _schemaId;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _http = host.UseDatabase(_testDb);
        _catalog = new CatalogApiClient(_http);
        _custody = new CustodyApiClient(_http);

        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
        var unit = new PackagingUnit { Name = "Race unit" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "RC-", SequenceLength = 4 };
        db.AddRange(unit, schema);
        await db.SaveChangesAsync();
        (_unitId, _schemaId) = (unit.Id, schema.Id);
    }

    public async Task DisposeAsync()
    {
        _http?.Dispose();
        if (_testDb is not null)
        {
            await _testDb.DisposeAsync();
        }
    }

    [Fact]
    public async Task Racing_quantity_allocations_let_one_win_and_keep_the_total_balance()
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        await ReceiveAsync(templateId, 100);

        Task<ApiResult<long>> loser = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () =>
            loser = await StartBlockedAsync(() => AllocateAsync(Headquarters, CompanyA, templateId, 60)));
        var winner = await AllocateAsync(Headquarters, CompanyB, templateId, 60);

        Assert.Equal(HttpStatusCode.Created, winner.Status);
        Assert.Equal(HttpStatusCode.Conflict, (await loser).Status);
        await AssertBalanceAsync(Headquarters, templateId, available: 40, inTransit: 60);
        Assert.Equal(winner.Data, Assert.Single((await _custody.ListAllocationsAsync()).Data).Id);
    }

    [Fact]
    public async Task Racing_allocations_of_the_same_serials_let_only_one_win()
    {
        var templateId = await CreateTemplateAsync("SERIALIZED");
        await ReceiveAsync(templateId, 3, "RC-0001", "RC-0030");

        Task<ApiResult<long>> loser = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => loser = await StartBlockedAsync(
            () => AllocateAsync(Headquarters, CompanyA, templateId, 1, "RC-0011", "RC-0020")));
        var winner = await AllocateAsync(Headquarters, CompanyB, templateId, 1, "RC-0011", "RC-0020");

        Assert.Equal(HttpStatusCode.Created, winner.Status);
        Assert.Equal(HttpStatusCode.Conflict, (await loser).Status);
        Assert.Equal(
            ["RC-0001..RC-0010 AVAILABLE", "RC-0011..RC-0020 IN_TRANSIT", "RC-0021..RC-0030 AVAILABLE"],
            await HoldingsAsync(Headquarters));
    }

    [Fact]
    public async Task Serials_merged_into_a_holding_survive_a_racing_allocation_of_that_holding()
    {
        var templateId = await CreateTemplateAsync("SERIALIZED");
        await ReceiveAsync(templateId, 2, "RC-0001", "RC-0020");
        await ConfirmAsync((await AllocateAsync(Headquarters, CompanyA, templateId, 1, "RC-0001", "RC-0010")).Data, CompanyA);
        var pending = (await AllocateAsync(Headquarters, CompanyA, templateId, 1, "RC-0011", "RC-0020")).Data;

        host.CustodySaveRace.RunBeforeNextSave(() => ConfirmAsync(pending, CompanyA));
        var loser = await AllocateAsync(CompanyA, DepartmentA, templateId, 1, "RC-0001", "RC-0010");

        AssertConcurrencyConflict(loser);
        Assert.Equal(["RC-0001..RC-0020 AVAILABLE"], await HoldingsAsync(CompanyA));
    }

    [Fact]
    public async Task First_delivery_racing_a_receipt_into_the_same_custodian_reports_a_stock_conflict_and_succeeds_on_retry()
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        await ReceiveAsync(templateId, 100);
        var first = (await AllocateAsync(Headquarters, CompanyA, templateId, 10)).Data;

        host.CustodySaveRace.RunBeforeNextSave(async () => Assert.Equal(
            HttpStatusCode.Created,
            (await RecordReceiptAsync(templateId, 20, receiverId: CompanyA)).Status));
        using var response = await _http.PostAsync(
            $"/api/v1/custody/allocations/{first}/confirm",
            System.Net.Http.Json.JsonContent.Create(new ConfirmAllocationReceiptRequest(CompanyA)));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains(ConcurrencyMessage, await response.Content.ReadAsStringAsync());
        await AssertBalanceAsync(CompanyA, templateId, available: 20, inTransit: 0);

        await ConfirmAsync(first, CompanyA);
        await AssertBalanceAsync(CompanyA, templateId, available: 30, inTransit: 0);
        await AssertBalanceAsync(Headquarters, templateId, available: 90, inTransit: 0);
    }

    [Fact]
    public async Task Confirmation_waits_for_a_running_adjustment_and_is_refused_if_the_recipient_has_not_seen_it()
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        await ReceiveAsync(templateId, 100);
        var id = (await AllocateAsync(Headquarters, CompanyA, templateId, 10)).Data;
        Task<HttpStatusCode> ConfirmSeenAsync(int adjustments) => _custody.ConfirmAllocationAsync(
            id, new ConfirmAllocationReceiptRequest(CompanyA, ExpectedAdjustments: adjustments));

        Task<HttpStatusCode> confirmation = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => confirmation = await StartBlockedAsync(() => ConfirmSeenAsync(0)));
        Assert.Equal(HttpStatusCode.NoContent, (await AdjustAsync(id, templateId, 7)).Status);

        Assert.Equal(HttpStatusCode.Conflict, await confirmation);
        await AssertBalanceAsync(Headquarters, templateId, available: 93, inTransit: 7);
        Assert.Equal(HttpStatusCode.NoContent, await ConfirmSeenAsync(1));
        await AssertBalanceAsync(CompanyA, templateId, available: 7, inTransit: 0);
    }

    [Fact]
    public async Task Adjustment_waits_for_a_running_confirmation_and_is_refused()
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        await ReceiveAsync(templateId, 100);
        var id = (await AllocateAsync(Headquarters, CompanyA, templateId, 10)).Data;

        Task<ApiResult<object>> adjustment = null!;
        host.CustodySaveRace.RunBeforeNextSave(
            async () => adjustment = await StartBlockedAsync(() => AdjustAsync(id, templateId, 7)));
        await ConfirmAsync(id, CompanyA);

        Assert.Equal(HttpStatusCode.Conflict, (await adjustment).Status);
        await AssertBalanceAsync(Headquarters, templateId, available: 90, inTransit: 0);
        await AssertBalanceAsync(CompanyA, templateId, available: 10, inTransit: 0);
    }

    [Theory]
    [InlineData("allocate")]
    [InlineData("reject")]
    [InlineData("withdraw")]
    public async Task Allocation_for_a_request_waits_for_whoever_is_closing_it_and_is_refused(string rival)
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        await ReceiveAsync(templateId, 100);
        var requestId = await RequestAsync(templateId, 10);

        Task<ApiResult<long>> allocation = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () =>
            allocation = await StartBlockedAsync(() => AllocateForRequestAsync(requestId, templateId, 10)));
        Assert.Equal(rival == "allocate" ? HttpStatusCode.Created : HttpStatusCode.NoContent, rival == "allocate"
            ? (await AllocateForRequestAsync(requestId, templateId, 10)).Status
            : (await _custody.CloseAllocationRequestAsync(requestId, rival, new(rival == "reject" ? Headquarters : CompanyA, "x"))).Status);

        Assert.Equal(HttpStatusCode.Conflict, (await allocation).Status);
        var reserved = rival == "allocate" ? 10 : 0;
        await AssertBalanceAsync(Headquarters, templateId, available: 100 - reserved, inTransit: reserved);
    }

    [Fact]
    public async Task Rejection_waits_for_a_running_allocation_and_is_refused()
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        await ReceiveAsync(templateId, 100);
        var requestId = await RequestAsync(templateId, 10);

        Task<ApiResult<object>> rejection = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => rejection = await StartBlockedAsync(
            () => _custody.CloseAllocationRequestAsync(requestId, "reject", new(Headquarters, "x"))));
        Assert.Equal(HttpStatusCode.Created, (await AllocateForRequestAsync(requestId, templateId, 10)).Status);

        Assert.Equal(HttpStatusCode.Conflict, (await rejection).Status);
        Assert.Equal("ALLOCATED", (await _custody.GetAllocationRequestAsync(requestId)).Data.Status);
    }

    [Fact]
    public async Task Racing_receipts_of_overlapping_serials_let_only_one_win()
    {
        var templateId = await CreateTemplateAsync("SERIALIZED");

        Task<ApiResult<long>> rival = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () =>
            rival = await StartBlockedAsync(() => RecordReceiptAsync(templateId, 1, "RC-0010", "RC-0019")));
        var winner = await RecordReceiptAsync(templateId, 1, "RC-0001", "RC-0010");
        var loser = await rival;

        Assert.Equal(HttpStatusCode.Created, winner.Status);
        Assert.Equal(HttpStatusCode.Conflict, loser.Status);
        Assert.Equal("The serial range overlaps an existing stock receipt for this template.", loser.Message);
        Assert.Equal(["RC-0001..RC-0010 AVAILABLE"], await HoldingsAsync(Headquarters));

        await ReceiveAsync(templateId, 1, "RC-0011", "RC-0020");
        Assert.Equal(["RC-0001..RC-0020 AVAILABLE"], await HoldingsAsync(Headquarters));
    }

    [Fact]
    public async Task Racing_receipts_of_one_print_batch_never_exceed_its_quantity()
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        var batchId = await _testDb.AddPrintBatchAsync(templateId, 100);

        Task<ApiResult<long>> rival = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () =>
            rival = await StartBlockedAsync(ReceiveBatchAsync));
        Assert.Equal(HttpStatusCode.Created, (await ReceiveBatchAsync()).Status);

        var refused = await rival;
        Assert.Equal(HttpStatusCode.Conflict, refused.Status);
        Assert.Equal("Received quantity exceeds the print batch quantity.", refused.Message);
        await AssertBalanceAsync(Headquarters, templateId, 60, 0);

        Task<ApiResult<long>> ReceiveBatchAsync() => _custody.RecordStockReceiptAsync(
            new RecordStockReceiptRequest(Headquarters, new DateOnly(2026, 12, 6), null,
                [new StockReceiptLineInput(templateId, 60, _unitId, 1000m, batchId)]));
    }

    [Theory]
    [InlineData("edit")]
    [InlineData("delete")]
    public async Task Changing_a_print_batch_waits_for_a_running_receipt_of_its_stock_and_is_refused(string change)
    {
        var templateId = await CreateTemplateAsync("QUANTITY");
        var printer = new Printer { Name = "Race printer", TaxCode = "0300111222" };
        await _testDb.SeedCatalogAsync(printer);
        var batch = new WritePrintBatchRequest(printer.Id, new DateOnly(2026, 12, 5), 100, _unitId, 1000m, "VND", templateId);
        var batchId = (await _catalog.RecordPrintBatchAsync(batch)).Data;

        Task<HttpStatusCode> rival = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => rival = await StartBlockedAsync(() => change == "edit"
            ? _catalog.UpdatePrintBatchAsync(batchId, batch with { Quantity = 10 })
            : _catalog.DeletePrintBatchAsync(batchId)));
        var receipt = await _custody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Headquarters, new DateOnly(2026, 12, 6), null,
            [new StockReceiptLineInput(templateId, 60, _unitId, 1000m, batchId)]));

        Assert.Equal(HttpStatusCode.Created, receipt.Status);
        Assert.Equal(HttpStatusCode.Conflict, await rival);
        Assert.Equal(100, (await _catalog.GetPrintBatchAsync(batchId)).Data.Quantity);
    }

    [Fact]
    public async Task Receipts_that_deadlock_on_each_others_serials_report_a_conflict()
    {
        var templateId = await CreateTemplateAsync("SERIALIZED");
        await using var rival = new NpgsqlConnection(_testDb.ConnectionString);
        await rival.OpenAsync();
        await ExecuteAsync(rival, "SET deadlock_timeout = '1min'");
        await using var rivalTransaction = await rival.BeginTransactionAsync();
        await ExecuteAsync(rival, $"""
            INSERT INTO stock_receipt (code, receiving_custodian_id, received_on, recorded_by)
            VALUES ('PN-B', {Headquarters}, '2026-12-06', 'rival')
            """);
        await InsertRivalLineAsync(rival, templateId, 11, 20);

        var request = _custody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Headquarters, new DateOnly(2026, 12, 6), null,
            [
                new StockReceiptLineInput(templateId, 1, _unitId, 1000m, await _testDb.AddPrintBatchAsync(templateId, 1, "RC-0001", "RC-0010"), "RC-0001", "RC-0010"),
                new StockReceiptLineInput(templateId, 1, _unitId, 1000m, await _testDb.AddPrintBatchAsync(templateId, 1, "RC-0011", "RC-0020"), "RC-0011", "RC-0020"),
            ]));
        await WaitForBlockedSessionAsync();

        await InsertRivalLineAsync(rival, templateId, 1, 10);
        await rivalTransaction.RollbackAsync();

        AssertConcurrencyConflict(await request);
        Assert.Empty(await HoldingsAsync(Headquarters));
    }

    private static void AssertConcurrencyConflict(ApiResult<long> result)
    {
        Assert.Equal(HttpStatusCode.Conflict, result.Status);
        Assert.Equal(ConcurrencyMessage, result.Message);
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    private Task InsertRivalLineAsync(NpgsqlConnection rival, long templateId, long from, long to) =>
        ExecuteAsync(rival, $"""
            INSERT INTO stock_receipt_line (stock_receipt_id, template_id, quantity, packaging_unit_id, unit_price,
                serial_count, seq_from, seq_to, serial_from, serial_to)
            SELECT id, {templateId}, 1, {_unitId}, 1000, {to - from + 1}, {from}, {to}, 'RC-{from:0000}', 'RC-{to:0000}'
            FROM stock_receipt WHERE code = 'PN-B'
            """);

    private async Task WaitForBlockedSessionAsync()
    {
        await using var connection = new NpgsqlConnection(_testDb.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
            connection);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        while ((long)(await command.ExecuteScalarAsync(timeout.Token))! == 0)
        {
            await Task.Delay(10, timeout.Token);
        }
    }

    private async Task<long> CreateTemplateAsync(string trackingMode)
    {
        var created = await _catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "RACE-01",
            Version: 1,
            Name: "Race Template",
            PromulgationDecision: "QD-RACE",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: _unitId,
            ManagementUnitId: _unitId,
            TrackingMode: trackingMode,
            PlyCount: 1,
            ContentMode: "BLANK",
            SerialSchemaId: trackingMode == "SERIALIZED" ? _schemaId : null));
        Assert.Equal(HttpStatusCode.Created, created.Status);
        return created.Data;
    }

    private async Task ReceiveAsync(long templateId, int quantity, string? from = null, string? to = null) =>
        Assert.Equal(HttpStatusCode.Created, (await RecordReceiptAsync(templateId, quantity, from, to)).Status);

    private async Task<ApiResult<long>> RecordReceiptAsync(
        long templateId, int quantity, string? from = null, string? to = null, long? receiverId = null) =>
        await _custody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            receiverId ?? Headquarters, new DateOnly(2026, 12, 6), null,
            [new StockReceiptLineInput(templateId, quantity, _unitId, 1000m, await _testDb.AddPrintBatchAsync(templateId, quantity, from, to), from, to)]));

    private Task<ApiResult<long>> AllocateAsync(
        long fromId, long toId, long templateId, int quantity, string? from = null, string? to = null) =>
        _custody.CreateAllocationAsync(new CreateAllocationRequest(
            fromId, toId, new DateOnly(2026, 12, 7), null,
            [new AllocationLineInput(templateId, quantity, _unitId, from, to)]));

    private async Task<long> RequestAsync(long templateId, int quantity)
    {
        var request = await _custody.SubmitAllocationRequestAsync(new SubmitAllocationRequest(
            CompanyA, new DateOnly(2026, 12, 7), [new AllocationRequestLineInput(templateId, quantity)]));
        Assert.Equal(HttpStatusCode.Created, request.Status);
        return request.Data;
    }

    private Task<ApiResult<long>> AllocateForRequestAsync(long requestId, long templateId, int quantity) =>
        _custody.CreateAllocationAsync(new CreateAllocationRequest(
            Headquarters, CompanyA, new DateOnly(2026, 12, 7), null,
            [new AllocationLineInput(templateId, quantity, _unitId)], null, requestId));

    private Task<ApiResult<object>> AdjustAsync(long id, long templateId, int quantity) =>
        _custody.AdjustAllocationAsync(id, new AdjustAllocationRequest(
            Headquarters, CompanyA, "Giao thiếu", [new AllocationLineInput(templateId, quantity, _unitId)]));

    private static async Task<Task<T>> StartBlockedAsync<T>(Func<Task<T>> send)
    {
        var request = send();
        Assert.NotSame(request, await Task.WhenAny(request, Task.Delay(TimeSpan.FromMilliseconds(500))));
        return request;
    }

    private async Task ConfirmAsync(long allocationId, long custodianId) =>
        Assert.Equal(HttpStatusCode.NoContent, await _custody.ConfirmAllocationAsync(
            allocationId, new ConfirmAllocationReceiptRequest(custodianId)));

    private async Task AssertBalanceAsync(long custodianId, long templateId, int available, int inTransit)
    {
        var stock = (await _custody.GetCustodianStockAsync(custodianId)).Data;
        var balance = Assert.Single(stock.QuantityBalances, b => b.TemplateId == templateId);
        Assert.Equal((available, inTransit), (balance.AvailableQuantity, balance.InTransitQuantity));
    }

    private async Task<string[]> HoldingsAsync(long custodianId)
    {
        CustodianStock stock = (await _custody.GetCustodianStockAsync(custodianId)).Data;
        return [.. stock.SerialHoldings.Select(h => $"{h.SerialFrom}..{h.SerialTo} {h.Status}")];
    }
}

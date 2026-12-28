using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class RecallTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);

    private ModuleTestDatabase _database = null!;
    private long _unitId;
    private int _codes;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Tờ" };
        await _database.SeedCatalogAsync(unit);
        _unitId = unit.Id;
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Serialized_recall_moves_stock_only_on_confirmation_and_merges_it_back()
    {
        var templateId = await SerialTemplateAsync();
        await StockAsync(templateId, 100, to: CompanyA, from: 1, count: 40);
        Assert.Equal("41-100 AVAILABLE", await SerialsAsync(Headquarters));

        var recallId = await RecallAsync(Headquarters, CompanyA, templateId, 40);
        Assert.Equal("1-40 AVAILABLE", await SerialsAsync(CompanyA));

        await ReturnAsync(recallId, CompanyA, Range(templateId, 31, 40), Range(templateId, 1, 30));
        Assert.Equal("1-30 IN_TRANSIT,31-40 IN_TRANSIT", await SerialsAsync(CompanyA));
        Assert.Equal("41-100 AVAILABLE", await SerialsAsync(Headquarters));
        await using (var db = _database.CreateCustodyContext())
        {
            Assert.All(
                await db.SerialHoldings.Where(h => h.Status == "IN_TRANSIT").ToListAsync(),
                h => Assert.Equal((recallId, (long?)null), (h.LockedByRecallId!.Value, h.LockedByAllocationId)));
        }

        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, Headquarters)));
        Assert.Equal("", await SerialsAsync(CompanyA));
        Assert.Equal("1-100 AVAILABLE", await SerialsAsync(Headquarters));

        var recall = await GetAsync(recallId);
        Assert.Equal((RecallStatus.Confirmed, "system", "system"), (recall.Status, recall.RequestedBy, recall.ClosedBy));
        Assert.Null(Assert.Single(recall.Returns).ShortfallReason);
    }

    [Fact]
    public async Task Quantity_recall_may_return_less_with_a_reason_and_then_closes()
    {
        var templateId = await QuantityTemplateAsync();
        await StockAsync(templateId, 100, to: CompanyA, count: 60);
        var recallId = await RecallAsync(Headquarters, CompanyA, templateId, 50);

        var noReason = await Assert.ThrowsAsync<ValidationException>(() =>
            ReturnAsync(recallId, CompanyA, new RecallReturnLineInput(templateId, 30)));
        Assert.Contains(noReason.Errors, e => e.PropertyName == "ShortfallReason");
        Assert.Equal((60, 0), await BalanceAsync(CompanyA, templateId));

        await ReturnAsync(recallId, CompanyA, "Còn thiếu 20", new RecallReturnLineInput(templateId, 30));
        Assert.Equal((30, 30), await BalanceAsync(CompanyA, templateId));
        Assert.Equal((40, 0), await BalanceAsync(Headquarters, templateId));

        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, Headquarters)));
        Assert.Equal((30, 0), await BalanceAsync(CompanyA, templateId));
        Assert.Equal((70, 0), await BalanceAsync(Headquarters, templateId));

        var recall = await GetAsync(recallId);
        Assert.Equal((RecallStatus.Confirmed, "Còn thiếu 20"), (recall.Status, recall.Returns[0].ShortfallReason));
        await AssertConflictAsync(() => ReturnAsync(recallId, CompanyA, new RecallReturnLineInput(templateId, 20)));
    }

    [Fact]
    public async Task Sent_back_return_restores_stock_and_keeps_both_attempts()
    {
        var serialId = await SerialTemplateAsync();
        var quantityId = await QuantityTemplateAsync();
        await StockAsync(serialId, 30, to: CompanyA, from: 1, count: 30);
        await StockAsync(quantityId, 10, to: CompanyA, count: 10);
        var recallId = await InvokeAsync<long>(new CreateRecallRequest(
            Headquarters, CompanyA, Day, "Dư tồn", [new RecallLineInput(serialId, 20), new RecallLineInput(quantityId, 5)]));

        await ReturnAsync(recallId, CompanyA, Range(serialId, 1, 20), new RecallReturnLineInput(quantityId, 5));
        Assert.True(await InvokeAsync<bool>(new SendBackRecall(recallId, Headquarters, "Chỉ đếm được 15")));
        Assert.Equal("1-30 AVAILABLE", await SerialsAsync(CompanyA));
        Assert.Equal((10, 0), await BalanceAsync(CompanyA, quantityId));
        Assert.Equal(RecallStatus.Requested, (await GetAsync(recallId)).Status);

        await ReturnAsync(recallId, CompanyA, "Đếm lại", Range(serialId, 6, 20), new RecallReturnLineInput(quantityId, 5));
        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, Headquarters)));
        Assert.Equal("6-20 AVAILABLE", await SerialsAsync(Headquarters));
        Assert.Equal("1-5 AVAILABLE,21-30 AVAILABLE", await SerialsAsync(CompanyA));
        Assert.Equal((5, 0), await BalanceAsync(Headquarters, quantityId));

        var attempts = (await GetAsync(recallId)).Returns;
        Assert.Equal(("Chỉ đếm được 15", null), (attempts[0].SentBackReason, attempts[1].SentBackReason));
        Assert.Equal([20, 15], attempts.Select(a => a.Lines.Single(l => l.TemplateId == serialId).Quantity).ToArray());
        Assert.Equal("system", attempts[0].SentBackBy);
    }

    [Fact]
    public async Task Each_step_is_allowed_only_from_its_status_and_by_its_own_side()
    {
        var templateId = await QuantityTemplateAsync();
        await StockAsync(templateId, 100, to: CompanyA, count: 100);
        Task<bool> Return(long id, long custodian) => InvokeAsync<bool>(new ReturnRecall(id, new ReturnRecallRequest(
            custodian, Day, [new RecallReturnLineInput(templateId, 10)])));
        Task<bool> Confirm(long id, long custodian) => InvokeAsync<bool>(new ConfirmRecall(id, custodian));
        Task<bool> SendBack(long id, long custodian) => InvokeAsync<bool>(new SendBackRecall(id, custodian, "Lệch"));
        Task<bool> Cancel(long id, long custodian) => InvokeAsync<bool>(new CancelRecall(id, custodian, "Tạo nhầm"));
        Task<bool> Reject(long id, long custodian) => InvokeAsync<bool>(new RejectRecall(id, custodian, "Đang cần dùng"));

        async Task AssertOnlyAsync(long id, params string[] allowed)
        {
            var steps = new Dictionary<string, (Func<long, long, Task<bool>> Run, long Side)>
            {
                ["return"] = (Return, CompanyA),
                ["confirm"] = (Confirm, Headquarters),
                ["send-back"] = (SendBack, Headquarters),
                ["cancel"] = (Cancel, Headquarters),
                ["reject"] = (Reject, CompanyA),
            };
            foreach (var (name, (run, side)) in steps)
            {
                await AssertConflictAsync(() => run(id, side == Headquarters ? CompanyA : Headquarters));
                if (!allowed.Contains(name))
                {
                    await AssertConflictAsync(() => run(id, side));
                }
            }
        }

        var cancelled = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        await AssertOnlyAsync(cancelled, "return", "cancel", "reject");
        Assert.True(await Cancel(cancelled, Headquarters));
        await AssertOnlyAsync(cancelled);

        var rejected = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        Assert.True(await Reject(rejected, CompanyA));
        await AssertOnlyAsync(rejected);

        var confirmed = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        Assert.True(await Return(confirmed, CompanyA));
        await AssertOnlyAsync(confirmed, "confirm", "send-back");
        Assert.True(await Confirm(confirmed, Headquarters));
        await AssertOnlyAsync(confirmed);

        Assert.Equal((90, 0), await BalanceAsync(CompanyA, templateId));
        Assert.Equal((10, 0), await BalanceAsync(Headquarters, templateId));
        Assert.Equal(
            [(RecallStatus.Cancelled, "Tạo nhầm"), (RecallStatus.Rejected, "Đang cần dùng"), (RecallStatus.Confirmed, null)],
            (await InvokeAsync<Recall[]>(new ListRecalls())).Select(r => (r.Status, r.CloseReason)).ToArray());
        Assert.False(await Confirm(TestIds.Missing, Headquarters));
    }

    public static TheoryData<long, long> UnitsThatAreNotTheDirectSuperior => new()
    {
        { Headquarters, DepartmentA },
        { CompanyA, CompanyB },
        { CompanyA, Headquarters },
        { CompanyB, DepartmentA },
        { CompanyA, CompanyA },
    };

    [Theory]
    [MemberData(nameof(UnitsThatAreNotTheDirectSuperior))]
    public async Task Only_the_direct_superior_can_recall(long superior, long subordinate)
    {
        var templateId = await QuantityTemplateAsync();
        await StockAsync(templateId, 10, to: null);
        await AssertConflictAsync(() => RecallAsync(superior, subordinate, templateId, 1));
        Assert.Empty(await InvokeAsync<Recall[]>(new ListRecalls()));
    }

    [Fact]
    public async Task Requests_cannot_exceed_available_stock_minus_other_open_requests()
    {
        var templateId = await QuantityTemplateAsync();
        await StockAsync(templateId, 200, to: CompanyA, count: 150);
        await InvokeAsync<long>(Allocate(CompanyA, DepartmentA, new AllocationLineInput(templateId, 20, _unitId)));

        await AssertConflictAsync(() => RecallAsync(Headquarters, CompanyA, templateId, 131));
        var open = await RecallAsync(Headquarters, CompanyA, templateId, 100);
        await AssertConflictAsync(() => RecallAsync(Headquarters, CompanyA, templateId, 31));
        await RecallAsync(Headquarters, CompanyA, templateId, 30);

        Assert.True(await InvokeAsync<bool>(new RejectRecall(open, CompanyA, "Không đủ")));
        await RecallAsync(Headquarters, CompanyA, templateId, 100);
        Assert.Equal((130, 20), await BalanceAsync(CompanyA, templateId));

        await Assert.ThrowsAsync<ValidationException>(() => RecallAsync(Headquarters, TestIds.Missing, templateId, 1));
        await Assert.ThrowsAsync<ValidationException>(() => RecallAsync(Headquarters, CompanyA, TestIds.Missing, 1));
    }

    [Fact]
    public async Task Invalid_return_lines_are_rejected_with_their_line_number_and_leave_stock_unchanged()
    {
        var templateId = await SerialTemplateAsync();
        var otherId = await QuantityTemplateAsync();
        await StockAsync(templateId, 100, to: CompanyA, from: 1, count: 50);
        await StockAsync(otherId, 10, to: CompanyA, count: 10);
        await InvokeAsync<long>(Allocate(CompanyA, DepartmentA, new AllocationLineInput(templateId, 1, _unitId, Serial(41), Serial(50))));
        var recallId = await RecallAsync(Headquarters, CompanyA, templateId, 20);
        var good = Range(templateId, 1, 5);

        async Task InvalidAsync(string field, RecallReturnLineInput bad)
        {
            var error = await Assert.ThrowsAsync<ValidationException>(() => ReturnAsync(recallId, CompanyA, "x", good, bad));
            Assert.Equal(field, Assert.Single(error.Errors).PropertyName);
        }

        async Task ConflictAsync(string? message, params RecallReturnLineInput[] lines)
        {
            var error = await AssertConflictAsync(() => ReturnAsync(recallId, CompanyA, "x", lines));
            Assert.Contains(message ?? "", error.Message);
        }

        await InvalidAsync("Lines[1].SerialFrom", new(templateId, null, "WRONG-0006", "RC-0007"));
        await InvalidAsync("Lines[1].SerialFrom", new(templateId, null, "RC-006", "RC-0007"));
        await InvalidAsync("Lines[1].SerialFrom", Range(templateId, 9, 8));
        await InvalidAsync("Lines[1].SerialFrom", new(templateId, 5));
        await InvalidAsync("Lines[1].Quantity", new(templateId, 3, Serial(6), Serial(7)));
        await InvalidAsync("Lines[1].TemplateId", new(otherId, 5));
        await ConflictAsync("Line 2", good, Range(templateId, 60, 61));
        await ConflictAsync("Line 2", good, Range(templateId, 41, 42));
        await ConflictAsync("Line 2", good, Range(templateId, 40, 41));
        await ConflictAsync("overlapping", good, Range(templateId, 5, 6));
        await ConflictAsync("only 20", Range(templateId, 1, 21));

        Assert.Equal("1-40 AVAILABLE,41-50 IN_TRANSIT", await SerialsAsync(CompanyA));
        var recall = await GetAsync(recallId);
        Assert.Equal(RecallStatus.Requested, recall.Status);
        Assert.Empty(recall.Returns);
    }

    [Fact]
    public async Task Requests_do_not_reserve_stock_so_a_return_is_checked_again()
    {
        var templateId = await QuantityTemplateAsync();
        await StockAsync(templateId, 100, to: CompanyA, count: 100);
        var recallId = await RecallAsync(Headquarters, CompanyA, templateId, 80);
        await InvokeAsync<long>(Allocate(CompanyA, DepartmentA, new AllocationLineInput(templateId, 50, _unitId)));

        await AssertConflictAsync(() => ReturnAsync(recallId, CompanyA, new RecallReturnLineInput(templateId, 80)));
        await ReturnAsync(recallId, CompanyA, "Đã cấp cho PKT 01", new RecallReturnLineInput(templateId, 50));
        Assert.Equal((0, 100), await BalanceAsync(CompanyA, templateId));
    }

    [Fact]
    public async Task Recall_and_allocation_in_transit_for_one_template_settle_independently()
    {
        var serialId = await SerialTemplateAsync();
        var quantityId = await QuantityTemplateAsync();
        await StockAsync(serialId, 40, to: CompanyA, from: 1, count: 40);
        await StockAsync(quantityId, 40, to: CompanyA, count: 40);
        var allocationId = await InvokeAsync<long>(Allocate(CompanyA, DepartmentA,
            new AllocationLineInput(serialId, 1, _unitId, Serial(1), Serial(10)),
            new AllocationLineInput(quantityId, 10, _unitId)));
        var recallId = await InvokeAsync<long>(new CreateRecallRequest(
            Headquarters, CompanyA, Day, "Dư tồn", [new RecallLineInput(serialId, 10), new RecallLineInput(quantityId, 5)]));
        await ReturnAsync(recallId, CompanyA, Range(serialId, 11, 20), new RecallReturnLineInput(quantityId, 5));

        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, Headquarters)));
        Assert.Equal("1-10 IN_TRANSIT,21-40 AVAILABLE", await SerialsAsync(CompanyA));
        Assert.Equal((25, 10), await BalanceAsync(CompanyA, quantityId));

        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, DepartmentA)));
        Assert.Equal("1-10 AVAILABLE", await SerialsAsync(DepartmentA));
        Assert.Equal("11-20 AVAILABLE", await SerialsAsync(Headquarters));
        Assert.Equal((25, 0), await BalanceAsync(CompanyA, quantityId));
        Assert.Equal((10, 0), await BalanceAsync(DepartmentA, quantityId));
    }

    [Fact]
    public async Task Recalled_stock_can_be_lent_to_a_sibling_but_a_retired_template_only_comes_back()
    {
        var templateId = await SerialTemplateAsync();
        await StockAsync(templateId, 20, to: CompanyA, from: 1, count: 20);

        var loan = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        await ReturnAsync(loan, CompanyA, Range(templateId, 1, 10));
        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(loan, Headquarters)));
        var allocationId = await InvokeAsync<long>(Allocate(Headquarters, CompanyB,
            new AllocationLineInput(templateId, 1, _unitId, Serial(1), Serial(10))));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, CompanyB)));
        Assert.Equal("1-10 AVAILABLE", await SerialsAsync(CompanyB));

        Assert.True(await InvokeAsync<bool>(new RetireCertificateTemplate(templateId)));
        var retired = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        await ReturnAsync(retired, CompanyA, Range(templateId, 11, 20));
        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(retired, Headquarters)));
        Assert.Equal("11-20 AVAILABLE", await SerialsAsync(Headquarters));
        await AssertConflictAsync(() => InvokeAsync<long>(Allocate(Headquarters, CompanyB,
            new AllocationLineInput(templateId, 1, _unitId, Serial(11), Serial(20)))));
    }

    [Fact]
    public async Task Branch_locked_stock_comes_back_to_its_owner_but_no_higher()
    {
        var templateId = await QuantityTemplateAsync(ownerUnitId: CompanyA);
        await InvokeAsync<long>(Receive(CompanyA, new StockReceiptLineInput(templateId, 20, _unitId, 1000m, await _database.AddPrintBatchAsync(templateId, 20))));
        var allocationId = await InvokeAsync<long>(Allocate(CompanyA, DepartmentA, new AllocationLineInput(templateId, 10, _unitId)));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, DepartmentA)));

        await AssertConflictAsync(() => RecallAsync(Headquarters, CompanyA, templateId, 5));
        var recallId = await RecallAsync(CompanyA, DepartmentA, templateId, 10);
        await ReturnAsync(recallId, DepartmentA, new RecallReturnLineInput(templateId, 10));
        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, CompanyA)));
        Assert.Equal((20, 0), await BalanceAsync(CompanyA, templateId));
    }

    [Fact]
    public async Task Upgrading_a_database_with_an_allocation_in_transit_keeps_it_confirmable()
    {
        var templateId = await SerialTemplateAsync();
        long allocationId;
        await using (var db = _database.CreateCustodyContext())
        {
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("AddStockRowVersions");
            allocationId = (await db.Database.SqlQuery<long>($"""
                INSERT INTO allocation (code, from_custodian_id, to_custodian_id, allocated_on, status, recorded_by)
                VALUES ('CP-OLD', {Headquarters}, {CompanyA}, '2026-12-07', 'PENDING_CONFIRMATION', 'kt.tsc') RETURNING id AS "Value"
                """).ToListAsync()).Single();
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO allocation_line (allocation_id, template_id, quantity, packaging_unit_id, serial_count, seq_from, seq_to, serial_from, serial_to)
                VALUES ({allocationId}, {templateId}, 1, {_unitId}, 10, 1, 10, 'RC-0001', 'RC-0010');
                """);
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO serial_holding (template_id, custodian_id, seq_from, seq_to, serial_from, serial_to, status, locked_by_allocation_id)
                VALUES ({templateId}, {Headquarters}, 1, 10, 'RC-0001', 'RC-0010', 'IN_TRANSIT', {allocationId}),
                       ({templateId}, {Headquarters}, 11, 20, 'RC-0011', 'RC-0020', 'AVAILABLE', NULL);
                """);
            await migrator.MigrateAsync();
        }

        Assert.Equal("1-10 IN_TRANSIT,11-20 AVAILABLE", await SerialsAsync(Headquarters));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, CompanyA)));
        Assert.Equal("1-10 AVAILABLE", await SerialsAsync(CompanyA));

        var recallId = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        await ReturnAsync(recallId, CompanyA, Range(templateId, 1, 10));
        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, Headquarters)));
        Assert.Equal("1-20 AVAILABLE", await SerialsAsync(Headquarters));
    }

    [Fact]
    public async Task Tracking_settings_lock_once_stock_is_received_so_an_open_recall_can_still_be_confirmed()
    {
        var firstSchema = new SerialSchema { Kind = "PREFIXED", Prefix = "RC-", SequenceLength = 4 };
        var otherSchema = new SerialSchema { Kind = "PREFIXED", Prefix = "RX-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(firstSchema, otherSchema);
        var template = TemplateRequest("SERIALIZED", firstSchema.Id, null);
        var templateId = await InvokeAsync<long>(template);

        Assert.True(await InvokeAsync<bool>(new UpdateCertificateTemplate(
            templateId, template with { SerialSchemaId = otherSchema.Id })));
        Assert.True(await InvokeAsync<bool>(new UpdateCertificateTemplate(templateId, template)));

        await StockAsync(templateId, 30, to: CompanyA, from: 1, count: 30);
        var recallId = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        await ReturnAsync(recallId, CompanyA, Range(templateId, 1, 10));

        foreach (var change in new[]
        {
            template with { TrackingMode = "QUANTITY", SerialSchemaId = null },
            template with { SerialSchemaId = otherSchema.Id },
        })
        {
            await Assert.ThrowsAsync<CatalogConflictException>(() =>
                InvokeAsync<bool>(new UpdateCertificateTemplate(templateId, change)));
        }

        Assert.True(await InvokeAsync<bool>(new UpdateCertificateTemplate(templateId, template with { Name = "Renamed" })));
        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, Headquarters)));
        Assert.Equal("1-10 AVAILABLE", await SerialsAsync(Headquarters));
    }

    [Fact]
    public async Task Recall_stranded_by_an_earlier_tracking_change_can_still_be_confirmed()
    {
        var templateId = await SerialTemplateAsync();
        await StockAsync(templateId, 30, to: CompanyA, from: 1, count: 30);
        var recallId = await RecallAsync(Headquarters, CompanyA, templateId, 10);
        await ReturnAsync(recallId, CompanyA, Range(templateId, 1, 10));

        await using (var db = _database.CreateCatalogContext())
        {
            var template = await db.PublicationTemplates.Include(t => t.CertificateDetail).SingleAsync(t => t.Id == templateId);
            (template.CertificateDetail!.TrackingMode, template.CertificateDetail.SerialSchemaId) = ("QUANTITY", null);
            await db.SaveChangesAsync();
        }

        Assert.True(await InvokeAsync<bool>(new ConfirmRecall(recallId, Headquarters)));
        Assert.Equal("1-10 AVAILABLE", await SerialsAsync(Headquarters));
        Assert.Equal("11-30 AVAILABLE", await SerialsAsync(CompanyA));
    }

    private static string Serial(int sequence) => $"RC-{sequence:0000}";

    private static RecallReturnLineInput Range(long templateId, int from, int to) =>
        new(templateId, null, Serial(from), Serial(to));

    private static Task<CustodyConflictException> AssertConflictAsync(Func<Task> action) =>
        Assert.ThrowsAsync<CustodyConflictException>(action);

    private string NextCode() => $"T-{++_codes}";

    private async Task<T> InvokeAsync<T>(object message)
    {
        await using var scope = _database.CreateScope();
        return await scope.InvokeAsync<T>(message);
    }

    private async Task<long> SerialTemplateAsync()
    {
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "RC-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(schema);
        return await TemplateAsync("SERIALIZED", schema.Id, null);
    }

    private Task<long> QuantityTemplateAsync(long? ownerUnitId = null) => TemplateAsync("QUANTITY", null, ownerUnitId);

    private Task<long> TemplateAsync(string trackingMode, long? schemaId, long? ownerUnitId) =>
        InvokeAsync<long>(TemplateRequest(trackingMode, schemaId, ownerUnitId));

    private CreateCertificateTemplateRequest TemplateRequest(string trackingMode, long? schemaId, long? ownerUnitId) =>
        new(
            NextCode(), 1, "Recall template", "QD-RC", new DateOnly(2026, 12, 1),
            ownerUnitId is null ? "HQ_SHARED" : "BRANCH_LOCKED", _unitId, _unitId,
            trackingMode, 1, "BLANK", schemaId, ownerUnitId);

    private RecordStockReceiptRequest Receive(long custodianId, StockReceiptLineInput line) =>
        new(custodianId, Day, null, [line]);

    private CreateAllocationRequest Allocate(long from, long to, params AllocationLineInput[] lines) =>
        new(from, to, Day, null, lines);

    private async Task StockAsync(long templateId, int received, long? to, int? from = null, int count = 0)
    {
        var serialized = from is not null;
        await InvokeAsync<long>(Receive(Headquarters, new StockReceiptLineInput(
            templateId, received, _unitId, 1000m, await _database.AddPrintBatchAsync(templateId, received, serialized ? Serial(1) : null, serialized ? Serial(received) : null),
            serialized ? Serial(1) : null, serialized ? Serial(received) : null)));
        if (to is not { } custodianId)
        {
            return;
        }

        var allocationId = await InvokeAsync<long>(Allocate(Headquarters, custodianId, new AllocationLineInput(
            templateId, count, _unitId,
            serialized ? Serial(from!.Value) : null, serialized ? Serial(from!.Value + count - 1) : null)));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, custodianId)));
    }

    private Task<long> RecallAsync(long superior, long subordinate, long templateId, int quantity) =>
        InvokeAsync<long>(new CreateRecallRequest(
            superior, subordinate, Day, "Dư tồn", [new RecallLineInput(templateId, quantity)]));

    private Task ReturnAsync(long recallId, long custodianId, params RecallReturnLineInput[] lines) =>
        ReturnAsync(recallId, custodianId, null, lines);

    private async Task ReturnAsync(
        long recallId, long custodianId, string? shortfallReason, params RecallReturnLineInput[] lines) =>
        Assert.True(await InvokeAsync<bool>(new ReturnRecall(recallId, new ReturnRecallRequest(
            custodianId, Day, lines, "BK-01", shortfallReason))));

    private async Task<Recall> GetAsync(long id) => (await InvokeAsync<Recall?>(new GetRecall(id)))!;

    private async Task<string> SerialsAsync(long custodianId) => string.Join(",",
        (await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId)))
            .SerialHoldings.Select(h => $"{h.SeqFrom}-{h.SeqTo} {h.Status}"));

    private async Task<(int Available, int InTransit)> BalanceAsync(long custodianId, long templateId)
    {
        var balance = Assert.Single(
            (await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId))).QuantityBalances,
            b => b.TemplateId == templateId);
        return (balance.AvailableQuantity, balance.InTransitQuantity);
    }
}

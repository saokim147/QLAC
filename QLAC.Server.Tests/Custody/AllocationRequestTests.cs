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

public class AllocationRequestTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);

    private ModuleTestDatabase _database = null!;
    private long _unitId;
    private long _serialId;
    private long _quantityId;
    private long _otherId;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Tờ" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "RQ-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, schema);
        _unitId = unit.Id;
        _serialId = await TemplateAsync("RQ-S", schema.Id);
        _quantityId = await TemplateAsync("RQ-Q");
        _otherId = await TemplateAsync("RQ-O");
        await InvokeAsync<long>(new RecordStockReceiptRequest("PN-RQ", Headquarters, Day, null,
        [
            new StockReceiptLineInput(_serialId, 100, _unitId, 1000m, null, Serial(1), Serial(100)),
            new StockReceiptLineInput(_quantityId, 100, _unitId, 1000m),
            new StockReceiptLineInput(_otherId, 100, _unitId, 1000m),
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
    public async Task Superior_allocates_what_was_asked_or_less_and_the_request_closes()
    {
        var id = await SubmitAsync("DN-1", CompanyA, (_serialId, 40), (_quantityId, 30));
        var open = await GetAsync(id);
        Assert.Equal((Headquarters, "REQUESTED", "system", "DL-01", null),
            (open.SuperiorCustodianId, open.Status, open.RequestedBy, open.ReceivingAgentCode, open.ClosedBy));
        Assert.Equal((100, 0), await BalanceAsync(Headquarters));

        var allocationId = await AllocateAsync("CP-1", CompanyA, id,
            Serials(1, 20), new(_serialId, 2, _unitId, Serial(41), Serial(60)), Units(_quantityId, 20));

        var closed = await GetAsync(id);
        Assert.Equal(("ALLOCATED", "system", allocationId, 3),
            (closed.Status, closed.ClosedBy, closed.Allocation!.Id, closed.Allocation.Lines.Count));
        Assert.Equal((80, 20), await BalanceAsync(Headquarters));
        Assert.Equal(id, (await InvokeAsync<Allocation?>(new GetAllocation(allocationId)))!.AllocationRequestId);

        await ConflictAsync(() => AllocateAsync("CP-2", CompanyA, id, Units(_quantityId, 1)));
        await ConflictAsync(() => InvokeAsync<bool>(new RejectAllocationRequest(id, Headquarters, "x")));
        await ConflictAsync(() => InvokeAsync<bool>(new WithdrawAllocationRequest(id, CompanyA, "x")));
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, CompanyA)));
    }

    [Fact]
    public async Task Allocation_that_does_not_answer_the_request_is_refused_and_leaves_it_open()
    {
        var id = await SubmitAsync("DN-1", CompanyA, (_serialId, 40), (_quantityId, 30));

        Assert.Equal("Line 1: this template was not requested.",
            await ConflictAsync(() => AllocateAsync("CP-1", CompanyA, id, Units(_otherId, 1))));
        Assert.Equal("Line 2: 41 allocated, but only 40 requested.",
            await ConflictAsync(() => AllocateAsync("CP-1", CompanyA, id, Serials(1, 40), Serials(51, 51))));
        await ConflictAsync(() => AllocateAsync("CP-1", CompanyB, id, Units(_quantityId, 1)));
        Assert.Equal("AllocationRequestId", Assert.Single((await Assert.ThrowsAsync<ValidationException>(
            () => AllocateAsync("CP-1", CompanyA, TestIds.Missing, Units(_quantityId, 1)))).Errors).PropertyName);

        await AllocateAsync("CP-DIRECT", CompanyB, null, Units(_quantityId, 90));
        await ConflictAsync(() => AllocateAsync("CP-1", CompanyA, id, Units(_quantityId, 20)));

        var request = await GetAsync(id);
        Assert.Equal(("REQUESTED", null, null), (request.Status, request.ClosedBy, request.Allocation));
        Assert.Equal("CP-DIRECT", Assert.Single(await InvokeAsync<Allocation[]>(new ListAllocations())).Code);
        Assert.Equal((10, 90), await BalanceAsync(Headquarters));
    }

    [Fact]
    public async Task Adjustment_keeps_the_custodian_that_asked_but_records_what_was_really_given()
    {
        var id = await SubmitAsync("DN-1", CompanyA, (_quantityId, 30));
        var allocationId = await AllocateAsync("CP-1", CompanyA, id, Units(_quantityId, 30));

        await ConflictAsync(() => InvokeAsync<bool>(new AdjustAllocation(allocationId, new(Headquarters, CompanyB, "Đổi đơn vị", [Units(_quantityId, 30)]))));
        Assert.True(await InvokeAsync<bool>(new AdjustAllocation(allocationId, new(Headquarters, CompanyA, "Giao thừa 5", [Units(_quantityId, 35)]))));

        Assert.Equal(35, Assert.Single((await GetAsync(id)).Allocation!.Lines).Quantity);
        Assert.Equal((65, 35), await BalanceAsync(Headquarters));
    }

    [Fact]
    public async Task Open_request_can_be_rejected_by_the_superior_or_withdrawn_by_the_requester()
    {
        var rejected = await SubmitAsync("DN-1", DepartmentA, (_quantityId, 5));
        var withdrawn = await SubmitAsync("DN-2", DepartmentA, (_quantityId, 5));

        await ConflictAsync(() => InvokeAsync<bool>(new RejectAllocationRequest(rejected, Headquarters, "x")));
        await ConflictAsync(() => InvokeAsync<bool>(new WithdrawAllocationRequest(rejected, CompanyA, "x")));
        await Assert.ThrowsAsync<ValidationException>(() => InvokeAsync<bool>(new RejectAllocationRequest(rejected, CompanyA, " ")));
        await Assert.ThrowsAsync<ValidationException>(() => InvokeAsync<bool>(new WithdrawAllocationRequest(withdrawn, DepartmentA, "")));
        Assert.False(await InvokeAsync<bool>(new RejectAllocationRequest(TestIds.Missing, CompanyA, "x")));

        Assert.True(await InvokeAsync<bool>(new RejectAllocationRequest(rejected, CompanyA, "Chưa quyết toán")));
        Assert.True(await InvokeAsync<bool>(new WithdrawAllocationRequest(withdrawn, DepartmentA, "Nhầm mẫu")));
        await ConflictAsync(() => InvokeAsync<bool>(new WithdrawAllocationRequest(rejected, DepartmentA, "x")));

        var requests = await InvokeAsync<AllocationRequest[]>(new ListAllocationRequests(SuperiorCustodianId: CompanyA));
        Assert.Equal([("REJECTED", "Chưa quyết toán", "system"), ("WITHDRAWN", "Nhầm mẫu", "system")],
            requests.Select(r => (r.Status, r.CloseReason, r.ClosedBy)));
        Assert.Equal(withdrawn, Assert.Single(await InvokeAsync<AllocationRequest[]>(
            new ListAllocationRequests(RequestingCustodianId: DepartmentA, Status: "WITHDRAWN"))).Id);
        Assert.Empty(await InvokeAsync<AllocationRequest[]>(new ListAllocationRequests(SuperiorCustodianId: Headquarters)));
    }

    [Fact]
    public async Task Invalid_requests_are_refused()
    {
        var lockedId = await TemplateAsync("RQ-B", ownerUnitId: CompanyA);
        Assert.True(await InvokeAsync<bool>(new RetireCertificateTemplate(_otherId)));
        await SubmitAsync("DN-1", CompanyA, (_quantityId, 1));

        async Task<string> InvalidAsync(string code, long from, params (long, int)[] lines) => Assert.Single(
            (await Assert.ThrowsAsync<ValidationException>(() => SubmitAsync(code, from, lines))).Errors).PropertyName;

        Assert.Equal("Code", await InvalidAsync("", CompanyA, (_quantityId, 1)));
        Assert.Equal("RequestingCustodianId", await InvalidAsync("DN-2", TestIds.Missing, (_quantityId, 1)));
        Assert.Equal("Lines", await InvalidAsync("DN-2", CompanyA));
        Assert.Equal("Lines", await InvalidAsync("DN-2", CompanyA, (_quantityId, 1), (_quantityId, 2)));
        Assert.Equal("Lines[0].Quantity", await InvalidAsync("DN-2", CompanyA, (_quantityId, 0)));
        Assert.Equal("Lines[1].TemplateId", await InvalidAsync("DN-2", CompanyA, (_quantityId, 1), (TestIds.Missing, 1)));

        await ConflictAsync(() => SubmitAsync("DN-1", CompanyA, (_quantityId, 1)));
        await ConflictAsync(() => SubmitAsync("DN-2", Headquarters, (_quantityId, 1)));
        await ConflictAsync(() => SubmitAsync("DN-2", CompanyA, (_otherId, 1)));
        await ConflictAsync(() => SubmitAsync("DN-2", CompanyB, (lockedId, 1)));
        await SubmitAsync("DN-2", DepartmentA, (lockedId, 1));
    }

    private static string Serial(int sequence) => $"RQ-{sequence:0000}";

    private AllocationLineInput Serials(int from, int to) =>
        new(_serialId, to - from + 1, _unitId, Serial(from), Serial(to));

    private AllocationLineInput Units(long templateId, int quantity) => new(templateId, quantity, _unitId);

    private Task<long> SubmitAsync(string code, long from, params (long TemplateId, int Quantity)[] lines) =>
        InvokeAsync<long>(new SubmitAllocationRequest(
            code, from, Day, [.. lines.Select(l => new AllocationRequestLineInput(l.TemplateId, l.Quantity))], "DL-01"));

    private Task<long> AllocateAsync(string code, long to, long? requestId, params AllocationLineInput[] lines) =>
        InvokeAsync<long>(new CreateAllocationRequest(code, Headquarters, to, Day, null, lines, null, requestId));

    private async Task<AllocationRequest> GetAsync(long id) =>
        (await InvokeAsync<AllocationRequest?>(new GetAllocationRequest(id)))!;

    private static async Task<string> ConflictAsync(Func<Task> act) =>
        (await Assert.ThrowsAsync<CustodyConflictException>(act)).Message;

    private Task<long> TemplateAsync(string code, long? schemaId = null, long? ownerUnitId = null) =>
        InvokeAsync<long>(new CreateCertificateTemplateRequest(
            Code: code,
            Version: 1,
            Name: "Request template",
            PromulgationDecision: "QD-RQ",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: ownerUnitId is null ? "HQ_SHARED" : "BRANCH_LOCKED",
            OwnerUnitId: ownerUnitId,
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

    private async Task<(int Available, int InTransit)> BalanceAsync(long custodianId)
    {
        var balance = Assert.Single(
            (await InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId))).QuantityBalances, b => b.TemplateId == _quantityId);
        return (balance.AvailableQuantity, balance.InTransitQuantity);
    }
}

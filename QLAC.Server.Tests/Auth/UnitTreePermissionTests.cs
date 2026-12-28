using System.Net;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Tests.TypedClient;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Auth;

public sealed class UnitTreePermissionTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);
    private const string Period = "from=2026-12-01&to=2026-12-31";

    private readonly List<HttpClient> _clients = [];
    private PostgresTestDatabase _testDb = null!;
    private CustodyApiClient _hq = null!;
    private CustodyApiClient _company = null!;
    private CustodyApiClient _otherCompany = null!;
    private CustodyApiClient _department = null!;
    private CustodyApiClient _admin = null!;
    private long _templateId;
    private long _unitId;
    private long _toCompany;
    private long _toDepartment;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _hq = ClientOf(TestActors.HqOfficer);
        _company = ClientOf(TestActors.CompanyAOperator);
        _otherCompany = ClientOf(TestActors.CompanyBOperator);
        _department = ClientOf(TestActors.DepartmentAOperator);
        _admin = ClientOf(TestActors.Admin);

        long schemaId;
        await using (var db = _testDb.CreateCatalogContext())
        {
            var unit = new PackagingUnit { Name = "Tree unit" };
            var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "TREE-", SequenceLength = 4 };
            db.AddRange(unit, schema);
            await db.SaveChangesAsync();
            (_unitId, schemaId) = (unit.Id, schema.Id);
        }

        _templateId = (await new CatalogApiClient(Track(host.CreateActorClient(_testDb, TestActors.HqOfficer)))
            .CreateTemplateAsync(new CreateCertificateTemplateRequest(
                "TREE", 1, "Tree", "QD-TREE", new DateOnly(2026, 12, 1), "HQ_SHARED", _unitId, _unitId,
                "SERIALIZED", 1, "BLANK", schemaId))).Data;
        Assert.Equal(HttpStatusCode.Created, (await ReceiveAsync(_hq, Headquarters, 1, 100)).Status);
        _toCompany = await TransferAsync(_hq, _company, Headquarters, CompanyA, 1, 50);
        _toDepartment = await TransferAsync(_company, _department, CompanyA, DepartmentA, 1, 20);
        await using var custody = _testDb.CreateCustodyContext();
        await custody.Allocations.ExecuteUpdateAsync(
            a => a.SetProperty(x => x.ConfirmedAt, new DateTimeOffset(2026, 12, 10, 9, 0, 0, TimeSpan.Zero)));
    }

    public async Task DisposeAsync()
    {
        host.RoleMatrix = null;
        _clients.ForEach(c => c.Dispose());
        if (_testDb is not null)
        {
            await _testDb.DisposeAsync();
        }
    }

    [Fact]
    public async Task Headquarters_and_admin_view_every_warehouse_and_the_others_only_their_own()
    {
        foreach (var (client, visible) in new[]
        {
            (_hq, new[] { Headquarters, CompanyA, CompanyB, DepartmentA }),
            (_admin, [Headquarters, CompanyA, CompanyB, DepartmentA]),
            (_company, [CompanyA]),
            (_otherCompany, [CompanyB]),
            (_department, [DepartmentA]),
        })
        {
            foreach (var custodianId in new[] { Headquarters, CompanyA, CompanyB, DepartmentA })
            {
                var expected = visible.Contains(custodianId) ? HttpStatusCode.OK : HttpStatusCode.Forbidden;
                Assert.Equal(expected, (await client.GetCustodianStockAsync(custodianId)).Status);
                Assert.Equal(expected, (await client.GetUsageReportAsync($"custodianId={custodianId}&{Period}")).Status);
            }
        }
    }

    [Fact]
    public async Task Headquarters_cannot_process_another_warehouse_but_admin_can()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await ReceiveAsync(_hq, CompanyA, 101, 110)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await AllocateAsync(_hq, CompanyA, DepartmentA, 21, 25)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await DeclareAsync(_hq, Headquarters, CompanyA, 21)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await _hq.CreateRecallAsync(RecallOf(CompanyA, DepartmentA, 1))).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await _hq.SubmitAllocationRequestAsync(
            new SubmitAllocationRequest(CompanyA, Day, [new AllocationRequestLineInput(_templateId, 1)]))).Status);

        Assert.Equal(HttpStatusCode.Created, (await ReceiveAsync(_admin, CompanyA, 101, 110)).Status);
        Assert.Equal(HttpStatusCode.Created, (await AllocateAsync(_admin, CompanyA, DepartmentA, 21, 25)).Status);
        Assert.Equal(HttpStatusCode.Created, (await DeclareAsync(_admin, Headquarters, CompanyA, 26)).Status);
    }

    [Fact]
    public async Task Headquarters_never_requests_stock_even_through_an_admin()
    {
        foreach (var client in new[] { _hq, _admin })
        {
            var submitted = await client.SubmitAllocationRequestAsync(
                new SubmitAllocationRequest(Headquarters, Day, [new AllocationRequestLineInput(_templateId, 1)]));
            Assert.Equal(HttpStatusCode.Conflict, submitted.Status);
        }

        Assert.Empty((await _admin.ListAllocationRequestsAsync()).Data);
    }

    [Fact]
    public async Task Transfers_are_visible_to_both_sides_only()
    {
        Assert.Equal([_toCompany, _toDepartment], await AllocationIdsAsync(_hq));
        Assert.Equal([_toCompany, _toDepartment], await AllocationIdsAsync(_company));
        Assert.Equal([_toDepartment], await AllocationIdsAsync(_department));
        Assert.Empty(await AllocationIdsAsync(_otherCompany));
        Assert.Equal(HttpStatusCode.Forbidden, (await _department.GetAllocationAsync(_toCompany)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await _otherCompany.GetAllocationAsync(_toDepartment)).Status);
        Assert.Empty((await _company.ListStockReceiptsAsync()).Data);
    }

    [Fact]
    public async Task Requests_are_answered_by_the_superior_and_hidden_from_other_units()
    {
        var submitted = await _department.SubmitAllocationRequestAsync(
            new SubmitAllocationRequest(DepartmentA, Day, [new AllocationRequestLineInput(_templateId, 5)]));
        Assert.Equal(HttpStatusCode.Created, submitted.Status);

        Assert.Single((await _company.ListAllocationRequestsAsync()).Data);
        Assert.Single((await _hq.ListAllocationRequestsAsync()).Data);
        Assert.Empty((await _otherCompany.ListAllocationRequestsAsync()).Data);
        Assert.Equal(HttpStatusCode.NotFound, (await _otherCompany.GetAllocationRequestAsync(submitted.Data)).Status);

        var rejection = new CloseAllocationRequestBody(CompanyA, "Hết hàng");
        Assert.Equal(HttpStatusCode.Forbidden, (await _hq.CloseAllocationRequestAsync(submitted.Data, "reject", rejection)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await _department.CloseAllocationRequestAsync(submitted.Data, "reject", rejection)).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await _company.CloseAllocationRequestAsync(submitted.Data, "reject", rejection)).Status);
    }

    [Fact]
    public async Task Recalls_need_the_unit_whose_turn_it_is_and_do_not_reveal_the_subordinate_stock()
    {
        var tooMany = await _company.CreateRecallAsync(RecallOf(CompanyA, DepartmentA, 21));
        Assert.Equal(HttpStatusCode.Conflict, tooMany.Status);
        Assert.DoesNotContain("20", tooMany.Message);
        var hqTooMany = await _hq.CreateRecallAsync(RecallOf(Headquarters, CompanyA, 31));
        Assert.Equal(HttpStatusCode.Conflict, hqTooMany.Status);
        Assert.Contains("has 30 available", hqTooMany.Message);

        var created = await _company.CreateRecallAsync(RecallOf(CompanyA, DepartmentA, 5));
        Assert.Equal(HttpStatusCode.Created, created.Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await _otherCompany.GetRecallAsync(created.Data)).Status);
        Assert.Empty((await _otherCompany.ListRecallsAsync()).Data);
        Assert.Single((await _department.ListRecallsAsync()).Data);

        Assert.Equal(HttpStatusCode.Forbidden, (await _company.RecallStepAsync(
            created.Data, "reject", new RecallReasonRequest(DepartmentA, "x"))).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await _department.RecallStepAsync(
            created.Data, "cancel", new RecallReasonRequest(CompanyA, "x"))).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await _department.RecallStepAsync(
            created.Data, "reject", new RecallReasonRequest(DepartmentA, "Đang dùng"))).Status);
    }

    [Fact]
    public async Task Units_declare_sales_from_their_own_warehouse_and_find_only_their_own_serials()
    {
        var declared = await DeclareAsync(_department, DepartmentA, DepartmentA, 1);
        Assert.Equal(HttpStatusCode.Created, declared.Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await DeclareAsync(_company, CompanyA, DepartmentA, 2)).Status);

        Assert.Equal(HttpStatusCode.OK, (await _department.GetTemporaryDeclarationAsync(declared.Data)).Status);
        Assert.Equal(HttpStatusCode.OK, (await _hq.GetTemporaryDeclarationAsync(declared.Data)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await _company.GetTemporaryDeclarationAsync(declared.Data)).Status);
        Assert.Empty((await _company.ListTemporaryDeclarationsAsync()).Data);

        Assert.Single((await _department.FindSerialAsync("TREE-0001")).Data);
        Assert.Single((await _hq.FindSerialAsync("TREE-0001")).Data);
        Assert.Empty((await _company.FindSerialAsync("TREE-0001")).Data);
        Assert.Single((await _company.FindSerialAsync("TREE-0030")).Data);
    }

    [Fact]
    public async Task Usage_report_covers_the_tree_for_headquarters_and_one_unit_for_a_company()
    {
        var hqRows = (await _hq.GetUsageReportAsync($"custodianId={Headquarters}&{Period}")).Data.Rows;
        Assert.Equal(new[] { Headquarters, CompanyA, DepartmentA }.Order(), hqRows.Select(r => r.CustodianId).Distinct().Order());
        var companyRows = (await _company.GetUsageReportAsync($"custodianId={CompanyA}&{Period}")).Data.Rows;
        Assert.Equal([CompanyA], companyRows.Select(r => r.CustodianId).Distinct());
    }

    [Fact]
    public async Task Agents_are_managed_by_their_unit_and_the_units_above_it()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await RegisterAsync(_otherCompany, "DL-X", DepartmentA)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await RegisterAsync(_department, "DL-X", CompanyA)).Status);
        var agent = await RegisterAsync(_company, "DL-1", DepartmentA);
        Assert.Equal(HttpStatusCode.Created, agent.Status);

        Assert.Single((await _department.ListRetailAgentsAsync()).Data.Items);
        Assert.Single((await _hq.ListRetailAgentsAsync()).Data.Items);
        Assert.Empty((await _otherCompany.ListRetailAgentsAsync()).Data.Items);

        Assert.Equal(HttpStatusCode.Forbidden, await _otherCompany.UpdateRetailAgentAsync(
            agent.Data, new UpdateRetailAgentRequest("Mới", CompanyB)));
        Assert.Equal(HttpStatusCode.Forbidden, await _company.UpdateRetailAgentAsync(
            agent.Data, new UpdateRetailAgentRequest("Mới", CompanyB)));
        Assert.Equal(HttpStatusCode.Forbidden, (await _otherCompany.AddAgencyContractAsync(
            agent.Data, new AgencyContractInput("HD-X", Day))).Status);
        Assert.Equal(HttpStatusCode.NoContent, await _department.UpdateRetailAgentAsync(
            agent.Data, new UpdateRetailAgentRequest("Mới", DepartmentA)));
    }

    [Fact]
    public async Task A_business_role_without_a_unit_opens_nothing()
    {
        var unassigned = ClientOf(TestActors.HqOfficer with
        {
            PrimaryCustodianId = null,
            AllowedCustodianIds = new HashSet<long>(),
        });

        Assert.Equal(HttpStatusCode.Forbidden, (await unassigned.GetCustodianStockAsync(Headquarters)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await unassigned.ListAllocationsAsync()).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await ReceiveAsync(unassigned, Headquarters, 101, 110)).Status);
    }

    [Fact]
    public async Task A_view_permission_for_every_unit_opens_every_list_and_nothing_to_write()
    {
        Assert.Equal(HttpStatusCode.Created, (await DeclareAsync(_department, DepartmentA, DepartmentA, 1)).Status);
        Assert.Equal(HttpStatusCode.Created, (await _company.CreateRecallAsync(RecallOf(CompanyA, DepartmentA, 5))).Status);
        Assert.Equal(HttpStatusCode.Created, (await _department.SubmitAllocationRequestAsync(
            new SubmitAllocationRequest(DepartmentA, Day, [new AllocationRequestLineInput(_templateId, 5)]))).Status);
        var agent = await RegisterAsync(_department, "DL-V", DepartmentA);
        Assert.Equal(HttpStatusCode.NoContent, (await _department.AddAgencyContractAsync(
            agent.Data, new AgencyContractInput("HD-V", Day))).Status);
        Assert.Equal(HttpStatusCode.Created, (await _department.RecordAgentTransferAsync(new RecordAgentTransferRequest(
            "TO_AGENT", DepartmentA, agent.Data, Day,
            [new AgentTransferLineInput(_templateId, null, Serial(2), Serial(3))]))).Status);

        var auditor = ClientOf(WithRoles(TestActors.CompanyBOperator,
            ("auditor", [new PermissionGrant(Permissions.StockView, Reach.All)])));

        Assert.Equal([_toCompany, _toDepartment], await AllocationIdsAsync(auditor));
        Assert.Single((await auditor.ListStockReceiptsAsync()).Data);
        Assert.Single((await auditor.ListTemporaryDeclarationsAsync()).Data);
        Assert.Single((await auditor.ListRecallsAsync()).Data);
        Assert.Single((await auditor.ListAllocationRequestsAsync()).Data);
        Assert.Single((await auditor.ListAgentTransfersAsync()).Data);
        Assert.Single((await auditor.ListRetailAgentsAsync()).Data.Items);
        Assert.Equal(HttpStatusCode.OK, (await auditor.GetCustodianStockAsync(DepartmentA)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await ReceiveAsync(auditor, CompanyB, 101, 110)).Status);
    }

    [Fact]
    public async Task A_permission_for_units_below_acts_on_them_shows_them_and_stops_at_other_companies()
    {
        var company = ClientOf(WithRoles(TestActors.CompanyAOperator,
            ("supervisor", [new PermissionGrant(Permissions.StockReceive, Reach.Below)]),
            ("seller", [new PermissionGrant(Permissions.SalesDeclare, Reach.Own)])));

        var received = await ReceiveAsync(company, DepartmentA, 101, 110);
        Assert.Equal(HttpStatusCode.Created, received.Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await ReceiveAsync(company, CompanyB, 111, 120)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await ReceiveAsync(company, Headquarters, 111, 120)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await DeclareAsync(company, CompanyA, DepartmentA, 1)).Status);

        Assert.Equal(received.Data, Assert.Single((await company.ListStockReceiptsAsync()).Data).Id);
        Assert.Single((await company.FindSerialAsync("TREE-0001")).Data);
        Assert.Equal(HttpStatusCode.Forbidden, (await company.GetCustodianStockAsync(CompanyB)).Status);
        var rows = (await company.GetUsageReportAsync($"custodianId={CompanyA}&{Period}")).Data.Rows;
        Assert.Equal(new[] { CompanyA, DepartmentA }.Order(), rows.Select(r => r.CustodianId).Distinct().Order());
    }

    [Fact]
    public async Task Agents_and_templates_follow_the_reach_of_their_own_permission()
    {
        var narrow = WithRoles(TestActors.CompanyAOperator, ("clerk",
            [new PermissionGrant(Permissions.AgentsManage, Reach.Own), new PermissionGrant(Permissions.CatalogWrite, Reach.Own)]));
        Assert.Equal(HttpStatusCode.Forbidden, (await RegisterAsync(ClientOf(narrow), "DL-R", DepartmentA)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, await CreateSharedTemplateAsync(narrow));

        var wide = WithRoles(TestActors.CompanyAOperator, ("clerk",
            [new PermissionGrant(Permissions.AgentsManage, Reach.All), new PermissionGrant(Permissions.CatalogWrite, Reach.All)]));
        Assert.Equal(HttpStatusCode.Created, (await RegisterAsync(ClientOf(wide), "DL-R", CompanyB)).Status);
        Assert.Single((await ClientOf(wide).ListRetailAgentsAsync()).Data.Items);
        Assert.Equal(HttpStatusCode.Created, await CreateSharedTemplateAsync(wide));
        Assert.Equal(HttpStatusCode.Forbidden, (await ClientOf(wide).GetCustodianStockAsync(CompanyB)).Status);
    }

    private async Task<HttpStatusCode> CreateSharedTemplateAsync(ActorContext actor) =>
        (await new CatalogApiClient(Track(host.CreateActorClient(_testDb, actor))).CreateTemplateAsync(
            new CreateCertificateTemplateRequest("SHARED", 1, "Shared", "QD-S", new DateOnly(2026, 12, 1), "HQ_SHARED",
                _unitId, _unitId, "QUANTITY", 1, "BLANK"))).Status;

    private ActorContext WithRoles(ActorContext actor, params (string Role, PermissionGrant[] Grants)[] roles)
    {
        host.RoleMatrix = TestRoleMatrix.Of(roles);
        return actor with { Roles = roles.Select(r => r.Role).ToHashSet(), RoleMatrix = host.RoleMatrix };
    }

    private CustodyApiClient ClientOf(ActorContext actor) => new(Track(host.CreateActorClient(_testDb, actor)));

    private HttpClient Track(HttpClient client)
    {
        _clients.Add(client);
        return client;
    }

    private static string Serial(int sequence) => $"TREE-{sequence:0000}";

    private static async Task<long[]> AllocationIdsAsync(CustodyApiClient client) =>
        [.. (await client.ListAllocationsAsync()).Data.Select(a => a.Id).Order()];

    private static Task<ApiResult<long>> RegisterAsync(CustodyApiClient client, string code, long custodianId) =>
        client.RegisterRetailAgentAsync(new RegisterRetailAgentRequest(code, "An", custodianId));

    private CreateRecallRequest RecallOf(long superior, long subordinate, int quantity) =>
        new(superior, subordinate, Day, "Dư tồn", [new RecallLineInput(_templateId, quantity)]);

    private async Task<ApiResult<long>> ReceiveAsync(CustodyApiClient client, long custodianId, int from, int to) =>
        await client.RecordStockReceiptAsync(new RecordStockReceiptRequest(custodianId, Day, null,
            [new StockReceiptLineInput(_templateId, 1, _unitId, 1000m, await _testDb.AddPrintBatchAsync(_templateId, 1, Serial(from), Serial(to)), Serial(from), Serial(to))]));

    private Task<ApiResult<long>> AllocateAsync(
        CustodyApiClient client, long from, long to, int serialFrom, int serialTo) =>
        client.CreateAllocationAsync(new CreateAllocationRequest(from, to, Day, null,
            [new AllocationLineInput(_templateId, 1, _unitId, Serial(serialFrom), Serial(serialTo))]));

    private Task<ApiResult<long>> DeclareAsync(CustodyApiClient client, long declaring, long holder, int sequence) =>
        client.RecordTemporaryDeclarationAsync(new RecordTemporaryDeclarationRequest(
            declaring, holder, new DateTimeOffset(2026, 12, 11, 14, 0, 0, TimeSpan.FromHours(7)), IssuanceSource.Phone,
            [new TemporaryDeclarationLineInput(_templateId, null, Serial(sequence), Serial(sequence))]));

    private async Task<long> TransferAsync(
        CustodyApiClient sender, CustodyApiClient recipient, long from, long to, int serialFrom, int serialTo)
    {
        var created = await AllocateAsync(sender, from, to, serialFrom, serialTo);
        Assert.Equal(HttpStatusCode.Created, created.Status);
        Assert.Equal(HttpStatusCode.NoContent, await recipient.ConfirmAllocationAsync(
            created.Data, new ConfirmAllocationReceiptRequest(to)));
        return created.Data;
    }
}

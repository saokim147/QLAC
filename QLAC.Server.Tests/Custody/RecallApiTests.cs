using System.Net;
using Microsoft.Extensions.DependencyInjection;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Queries;
using QLAC.Server.Tests.TypedClient;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class RecallApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);

    private PostgresTestDatabase _testDb = null!;
    private readonly List<HttpClient> _clients = [];
    private CustodyApiClient _hq = null!;
    private CustodyApiClient _branch = null!;
    private long _templateId;
    private long _unitId;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        var hqHttp = Track(host.CreateActorClient(_testDb, TestActors.HqOfficer));
        _hq = new CustodyApiClient(hqHttp);
        _branch = new CustodyApiClient(Track(host.CreateActorClient(_testDb, TestActors.CompanyAOperator)));

        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
            var unit = new PackagingUnit { Name = "Recall unit" };
            db.Add(unit);
            await db.SaveChangesAsync();
            _unitId = unit.Id;
        }

        _templateId = (await new CatalogApiClient(hqHttp).CreateTemplateAsync(new CreateCertificateTemplateRequest(
            "RC-API", 1, "Recall API", "QD-RC", new DateOnly(2026, 12, 1), "HQ_SHARED", _unitId, _unitId,
            "QUANTITY", 1, "BLANK"))).Data;
        Assert.Equal(HttpStatusCode.Created, (await _hq.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            "PN-RC", Headquarters, Day, null, [new StockReceiptLineInput(_templateId, 100, _unitId, 1000m)]))).Status);
        var allocation = await AllocateAsync("CP-RC", Headquarters, CompanyA, 60);
        Assert.Equal(HttpStatusCode.NoContent, await _branch.ConfirmAllocationAsync(
            allocation.Data, new ConfirmAllocationReceiptRequest(CompanyA)));
    }

    public async Task DisposeAsync()
    {
        _clients.ForEach(c => c.Dispose());
        if (_testDb is not null)
        {
            await _testDb.DisposeAsync();
        }
    }

    [Fact]
    public async Task Http_flow_stamps_the_signed_in_users_and_filters_the_list()
    {
        var created = await CreateAsync("TH-01", 50);
        Assert.Equal(HttpStatusCode.Created, created.Status);
        Assert.Equal($"/api/v1/custody/recalls/{created.Data}", created.Location);
        Assert.Equal("TH-01", Assert.Single((await _branch.ListRecallsAsync(
            new ListRecalls(SubordinateCustodianId: CompanyA, Status: "REQUESTED"))).Data).Code);
        Assert.Empty((await _hq.ListRecallsAsync(new ListRecalls(SuperiorCustodianId: CompanyA))).Data);

        Assert.Equal(HttpStatusCode.NoContent, (await _branch.RecallStepAsync(created.Data, "return", new
        {
            actingCustodianId = CompanyA,
            returnedOn = Day,
            returnedBy = "spoofed",
            lines = new[] { new { templateId = _templateId, quantity = 50 } },
        })).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await _hq.RecallStepAsync(created.Data, "send-back",
            new RecallReasonRequest(Headquarters, "Thiếu bảng kê"))).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await ReturnAsync(created.Data, 50)).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await _hq.RecallStepAsync(created.Data, "confirm",
            new { actingCustodianId = Headquarters, closedBy = "spoofed" })).Status);

        var recall = (await _hq.GetRecallAsync(created.Data)).Data;
        Assert.Equal(
            ("CONFIRMED", TestActors.HqOfficer.Username, TestActors.HqOfficer.Username),
            (recall.Status, recall.RequestedBy, recall.ClosedBy));
        Assert.Equal(2, recall.Returns.Count);
        Assert.All(recall.Returns, r => Assert.Equal(TestActors.CompanyAOperator.Username, r.ReturnedBy));
        Assert.Equal(TestActors.HqOfficer.Username, recall.Returns[0].SentBackBy);
        await AssertBalanceAsync(Headquarters, 90, 0);
        await AssertBalanceAsync(CompanyA, 10, 0);
    }

    [Fact]
    public async Task Errors_map_to_400_404_and_409()
    {
        var invalid = await _hq.CreateRecallAsync(new CreateRecallRequest("", Headquarters, CompanyA, Day, "", [], Day.AddDays(-1)));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.Status);
        Assert.Superset(new HashSet<string> { "Code", "Reason", "Lines", "DueOn" },
            invalid.Errors!.Select(e => e.Field).ToHashSet());
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.CreateRecallAsync(new CreateRecallRequest(
            "TH-DUP", Headquarters, CompanyA, Day, "x", [new RecallLineInput(_templateId, 1), new RecallLineInput(_templateId, 1)]))).Status);

        var id = (await CreateAsync("TH-01", 10)).Data;
        Assert.Equal(HttpStatusCode.Conflict, (await CreateAsync("TH-01", 10)).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await CreateAsync("TH-02", 51)).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await _hq.RecallStepAsync(id, "confirm", new ConfirmRecallRequest(Headquarters))).Status);
        foreach (var step in new[] { "cancel", "reject", "send-back" })
        {
            Assert.Equal(HttpStatusCode.BadRequest,
                (await _hq.RecallStepAsync(id, step, new RecallReasonRequest(Headquarters, " "))).Status);
            Assert.Equal(HttpStatusCode.NotFound,
                (await _hq.RecallStepAsync(TestIds.Missing, step, new RecallReasonRequest(Headquarters, "x"))).Status);
        }

        var badReturn = await _branch.RecallStepAsync(id, "return", new ReturnRecallRequest(0, Day, []));
        Assert.Equal(HttpStatusCode.BadRequest, badReturn.Status);
        Assert.Superset(new HashSet<string> { "ActingCustodianId", "Lines" }, badReturn.Errors!.Select(e => e.Field).ToHashSet());
        Assert.Equal(HttpStatusCode.NotFound, (await _hq.GetRecallAsync(TestIds.Missing)).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await ReturnAsync(TestIds.Missing, 1)).Status);
        Assert.Equal(HttpStatusCode.NotFound,
            (await _hq.RecallStepAsync(TestIds.Missing, "confirm", new ConfirmRecallRequest(Headquarters))).Status);
    }

    [Fact]
    public async Task Recall_endpoints_need_a_session_and_writes_need_custody_operator()
    {
        var id = (await CreateAsync("TH-01", 10)).Data;
        var anonymous = new CustodyApiClient(Track(host.CreateAnonymousClient(_testDb)));
        var newUser = new CustodyApiClient(Track(host.CreateActorClient(_testDb, TestActors.UnonboardedUser)));
        var editor = new CustodyApiClient(Track(host.CreateActorClient(_testDb, TestActors.HqOfficer with
        {
            Roles = new HashSet<string> { "catalog_editor" },
        })));

        Assert.Equal(HttpStatusCode.OK, (await editor.ListRecallsAsync()).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.ListRecallsAsync()).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await newUser.ListRecallsAsync()).Status);
        foreach (var (client, expected) in new[]
        {
            (anonymous, HttpStatusCode.Unauthorized), (newUser, HttpStatusCode.Forbidden), (editor, HttpStatusCode.Forbidden),
        })
        {
            Assert.Equal(expected, (await client.CreateRecallAsync(Request("TH-02", 1))).Status);
            foreach (var step in new[] { "return", "confirm", "send-back", "cancel", "reject" })
            {
                Assert.Equal(expected, (await client.RecallStepAsync(id, step, new RecallReasonRequest(Headquarters, "x"))).Status);
            }
        }
    }

    [Fact]
    public async Task Return_racing_an_allocation_of_the_same_stock_gets_409()
    {
        var id = (await CreateAsync("TH-01", 60)).Data;

        ApiResult<long> winner = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => winner = await AllocateAsync("CP-B", CompanyA, DepartmentA, 60));
        var loser = await ReturnAsync(id, 60);

        Assert.Equal((HttpStatusCode.Created, HttpStatusCode.Conflict), (winner.Status, loser.Status));
        await AssertBalanceAsync(CompanyA, 0, 60);
        Assert.Equal("REQUESTED", (await _hq.GetRecallAsync(id)).Data.Status);
    }

    [Fact]
    public async Task Cancel_racing_a_return_gets_409_and_stock_stays_in_transit()
    {
        var id = (await CreateAsync("TH-01", 60)).Data;

        ApiResult<object> winner = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => winner = await ReturnAsync(id, 60));
        var loser = await _hq.RecallStepAsync(id, "cancel", new RecallReasonRequest(Headquarters, "Tạo nhầm"));

        Assert.Equal((HttpStatusCode.NoContent, HttpStatusCode.Conflict), (winner.Status, loser.Status));
        Assert.Equal("RETURNED", (await _hq.GetRecallAsync(id)).Data.Status);
        await AssertBalanceAsync(CompanyA, 0, 60);
    }

    [Fact]
    public async Task Second_request_for_the_last_stock_waits_for_the_first_and_gets_409()
    {
        Task<ApiResult<long>> second = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () =>
        {
            second = CreateAsync("TH-B", 40);
            Assert.NotSame(second, await Task.WhenAny(second, Task.Delay(TimeSpan.FromMilliseconds(500))));
        });

        Assert.Equal(HttpStatusCode.Created, (await CreateAsync("TH-A", 40)).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await second).Status);
        Assert.Equal("TH-A", Assert.Single((await _hq.ListRecallsAsync()).Data).Code);
    }

    private HttpClient Track(HttpClient client)
    {
        _clients.Add(client);
        return client;
    }

    private CreateRecallRequest Request(string code, int quantity) =>
        new(code, Headquarters, CompanyA, Day, "Dư tồn", [new RecallLineInput(_templateId, quantity)]);

    private Task<ApiResult<long>> CreateAsync(string code, int quantity) => _hq.CreateRecallAsync(Request(code, quantity));

    private Task<ApiResult<object>> ReturnAsync(long id, int quantity) => _branch.RecallStepAsync(
        id, "return", new ReturnRecallRequest(CompanyA, Day, [new RecallReturnLineInput(_templateId, quantity)]));

    private Task<ApiResult<long>> AllocateAsync(string code, long from, long to, int quantity) =>
        (from == Headquarters ? _hq : _branch).CreateAllocationAsync(new CreateAllocationRequest(
            code, from, to, Day, null, [new AllocationLineInput(_templateId, quantity, _unitId)]));

    private async Task AssertBalanceAsync(long custodianId, int available, int inTransit)
    {
        var balance = Assert.Single(
            (await _hq.GetCustodianStockAsync(custodianId)).Data.QuantityBalances, b => b.TemplateId == _templateId);
        Assert.Equal((available, inTransit), (balance.AvailableQuantity, balance.InTransitQuantity));
    }
}

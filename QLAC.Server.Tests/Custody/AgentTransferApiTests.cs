using System.Net;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Tests.TypedClient;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class AgentTransferApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Today = VietnamTime.Today;

    private PostgresTestDatabase _testDb = null!;
    private readonly List<HttpClient> _clients = [];
    private CustodyApiClient _company = null!;
    private long _templateId;
    private long _agentId;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _company = ClientOf(TestActors.CompanyAOperator);
        PackagingUnit unit;
        await using (var db = _testDb.CreateCatalogContext())
        {
            unit = new PackagingUnit { Name = "Agent unit" };
            db.Add(unit);
            await db.SaveChangesAsync();
        }

        var http = host.CreateActorClient(_testDb, TestActors.HqOfficer);
        _clients.Add(http);
        _templateId = (await new CatalogApiClient(http).CreateTemplateAsync(new CreateCertificateTemplateRequest(
            "AT-API", 1, "Agent API", "QD-AT", new DateOnly(2026, 12, 1), "HQ_SHARED", unit.Id, unit.Id,
            "QUANTITY", 1, "BLANK"))).Data;
        Assert.Equal(HttpStatusCode.Created, (await _company.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            "PN-AT", CompanyA, Today, null, [new StockReceiptLineInput(_templateId, 20, unit.Id, 1000m)]))).Status);
        _agentId = (await _company.RegisterRetailAgentAsync(new RegisterRetailAgentRequest(
            "DL-1", "Trần Thị An", CompanyA, new AgencyContractInput("HD-1", Today)))).Data;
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
    public async Task Each_unit_hands_out_only_its_own_stock_and_headquarters_only_views_it()
    {
        var created = await _company.RecordAgentTransferAsync(Slip("GDL-1", 5));
        Assert.Equal((HttpStatusCode.Created, $"/api/v1/custody/agent-transfers/{created.Data}"), (created.Status, created.Location));

        var headquarters = ClientOf(TestActors.HqOfficer);
        var otherCompany = ClientOf(TestActors.CompanyBOperator);
        var department = ClientOf(TestActors.DepartmentAOperator);
        var anonymous = new CustodyApiClient(Track(host.CreateAnonymousClient(_testDb)));
        var editor = ClientOf(TestActors.CompanyAOperator with { Roles = new HashSet<string> { QlacRoles.CatalogEditor } });
        foreach (var (client, get, list, visible, write) in new[]
        {
            (_company, HttpStatusCode.OK, HttpStatusCode.OK, 1, HttpStatusCode.Created),
            (editor, HttpStatusCode.OK, HttpStatusCode.OK, 1, HttpStatusCode.Forbidden),
            (headquarters, HttpStatusCode.OK, HttpStatusCode.OK, 1, HttpStatusCode.Forbidden),
            (otherCompany, HttpStatusCode.Forbidden, HttpStatusCode.OK, 0, HttpStatusCode.Forbidden),
            (department, HttpStatusCode.Forbidden, HttpStatusCode.OK, 0, HttpStatusCode.Forbidden),
            (anonymous, HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, 0, HttpStatusCode.Unauthorized),
        })
        {
            Assert.Equal(get, (await client.GetAgentTransferAsync(created.Data)).Status);
            var transfers = await client.ListAgentTransfersAsync($"retailAgentId={_agentId}&custodianId={CompanyA}");
            Assert.Equal(list, transfers.Status);
            if (list == HttpStatusCode.OK)
            {
                Assert.Equal(visible, transfers.Data.Count(t => t.Id == created.Data));
            }

            Assert.Equal(write, (await client.RecordAgentTransferAsync(Slip("GDL-2", 1))).Status);
        }

        var slip = (await headquarters.GetAgentTransferAsync(created.Data)).Data;
        Assert.Equal((TestActors.CompanyAOperator.Username, "DL-1", "Trần Thị An"), (slip.RecordedBy, slip.RetailAgent!.Code, slip.RetailAgent.Name));
        var stock = (await _company.GetCustodianStockAsync(CompanyA)).Data;
        Assert.Equal((14, 6), (Assert.Single(stock.QuantityBalances).AvailableQuantity, Assert.Single(stock.AgentBalances).HeldQuantity));
    }

    [Fact]
    public async Task Errors_map_to_400_404_and_409()
    {
        var invalid = await _company.RecordAgentTransferAsync(new RecordAgentTransferRequest(
            "", "X", CompanyA, 0, Today.AddDays(1), []));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.Status);
        Assert.Equal(
            ["Code", "Direction", "Lines", "RetailAgentId", "TransferredOn"],
            invalid.Errors!.Select(e => e.Field).Distinct().Order(StringComparer.Ordinal).ToArray());
        Assert.Equal(HttpStatusCode.NotFound, (await _company.GetAgentTransferAsync(TestIds.Missing)).Status);
        Assert.Equal(HttpStatusCode.Created, (await _company.RecordAgentTransferAsync(Slip("GDL-1", 1))).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await _company.RecordAgentTransferAsync(Slip("GDL-1", 1))).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await _company.RecordAgentTransferAsync(Slip("GDL-2", 20))).Status);
    }

    [Fact]
    public async Task Selling_the_last_units_while_handing_them_out_gets_409()
    {
        ApiResult<long> winner = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => winner = await _company.RecordTemporaryDeclarationAsync(
            new RecordTemporaryDeclarationRequest(CompanyA, CompanyA, DateTimeOffset.UtcNow, IssuanceSource.Fax,
                [new TemporaryDeclarationLineInput(_templateId, 20)])));

        var loser = await _company.RecordAgentTransferAsync(Slip("GDL-1", 20));

        Assert.Equal((HttpStatusCode.Created, HttpStatusCode.Conflict), (winner.Status, loser.Status));
        Assert.Empty((await _company.ListAgentTransfersAsync()).Data);
        Assert.Empty((await _company.GetCustodianStockAsync(CompanyA)).Data.AgentBalances);
    }

    private RecordAgentTransferRequest Slip(string code, int quantity) => new(
        code, AgentTransferDirection.ToAgent, CompanyA, _agentId, Today, [new AgentTransferLineInput(_templateId, quantity)]);

    private CustodyApiClient ClientOf(ActorContext actor) => new(Track(host.CreateActorClient(_testDb, actor)));

    private HttpClient Track(HttpClient client)
    {
        _clients.Add(client);
        return client;
    }
}

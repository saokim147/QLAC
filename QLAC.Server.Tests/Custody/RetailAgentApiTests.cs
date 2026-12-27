using System.Net;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Queries;
using QLAC.Server.Tests.TypedClient;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class RetailAgentApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);

    private PostgresTestDatabase _testDb = null!;
    private readonly List<HttpClient> _clients = [];
    private CustodyApiClient _hq = null!;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _hq = new CustodyApiClient(Track(host.CreateActorClient(_testDb, TestActors.HqOfficer)));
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
    public async Task Agents_are_found_by_code_name_or_contract_number_with_an_exact_code_first()
    {
        await RegisterAsync("DL-10", "Lê Văn Bình", DepartmentA, "HD-77");
        await RegisterAsync(" dl-1 ", "Trần Thị An", CompanyB);

        var byCode = await SearchAsync("search=dl-1");
        Assert.Equal(["DL-1", "DL-10"], byCode.Select(a => a.Code).ToArray());
        Assert.Equal(["DL-1"], (await SearchAsync("search=Trần")).Select(a => a.Code).ToArray());
        Assert.Equal(["DL-10"], (await SearchAsync("search=hd-77")).Select(a => a.Code).ToArray());
        Assert.Empty(await SearchAsync("search=%25"));
        Assert.Equal(["DL-10"], (await SearchAsync($"managingCustodianId={CompanyA}")).Select(a => a.Code).ToArray());
        Assert.Empty(await SearchAsync($"managingCustodianId={CompanyA}&includeUnitsBelow=false"));
        Assert.Equal(["DL-10"], (await SearchAsync($"managingCustodianId={DepartmentA}&includeUnitsBelow=false")).Select(a => a.Code).ToArray());
        Assert.Equal(["DL-10"], (await SearchAsync("hasActiveContract=true")).Select(a => a.Code).ToArray());
        Assert.Equal(["DL-1"], (await SearchAsync("hasActiveContract=false")).Select(a => a.Code).ToArray());
        var secondPage = (await _hq.ListRetailAgentsAsync("page=2&pageSize=1")).Data;
        Assert.Equal((2L, "DL-10"), (secondPage.TotalCount, Assert.Single(secondPage.Items).Code));
    }

    [Theory]
    [InlineData(-10, null, null, "ACTIVE")]
    [InlineData(0, 0, null, "ACTIVE")]
    [InlineData(1, null, null, "UPCOMING")]
    [InlineData(-10, -1, null, "EXPIRED")]
    [InlineData(-10, 10, 1, "ACTIVE")]
    [InlineData(-10, 10, 0, "TERMINATED")]
    public async Task Contract_status_follows_its_dates(int startsIn, int? endsIn, int? terminatedIn, string status)
    {
        var id = await RegisterAsync("DL-1", "Trần Thị An", DepartmentA);
        Assert.Equal(HttpStatusCode.NoContent, (await _hq.AddAgencyContractAsync(id, new AgencyContractInput(
            "HD-1", Today.AddDays(startsIn), endsIn is { } end ? Today.AddDays(end) : null))).Status);
        if (terminatedIn is { } termination)
        {
            var contractId = Assert.Single(Assert.Single(await SearchAsync()).Contracts).Id;
            Assert.Equal(HttpStatusCode.NoContent, (await _hq.TerminateAgencyContractAsync(
                id, contractId, new TerminateAgencyContractRequest(Today.AddDays(termination), "Nghỉ bán"))).Status);
        }

        var agent = Assert.Single(await SearchAsync());
        Assert.Equal((status, status == "ACTIVE"), (Assert.Single(agent.Contracts).Status, agent.HasActiveContract));
        Assert.Equal(status == "ACTIVE" ? 1 : 0, (await SearchAsync("hasActiveContract=true")).Count);
    }

    [Fact]
    public async Task An_agent_can_be_renamed_moved_and_given_a_new_contract_after_termination()
    {
        var id = await RegisterAsync("DL-1", "Tran Thi An", DepartmentA, "HD-1");
        Assert.Equal(HttpStatusCode.NoContent, await _hq.UpdateRetailAgentAsync(id, new UpdateRetailAgentRequest("Trần Thị An", DepartmentB)));
        var first = Assert.Single(Assert.Single(await SearchAsync()).Contracts);
        var terminate = new TerminateAgencyContractRequest(Today, "Nghỉ bán");
        Assert.Equal(HttpStatusCode.NoContent, (await _hq.TerminateAgencyContractAsync(id, first.Id, terminate)).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await _hq.TerminateAgencyContractAsync(id, first.Id, terminate)).Status);
        Assert.Equal(HttpStatusCode.NoContent, (await _hq.AddAgencyContractAsync(id, new AgencyContractInput("HD-2", Today))).Status);

        var agent = Assert.Single(await SearchAsync());
        Assert.Equal(("Trần Thị An", DepartmentB, true), (agent.Name, agent.ManagingCustodianId, agent.HasActiveContract));
        Assert.Equal(["HD-2 ACTIVE", "HD-1 TERMINATED"], agent.Contracts.Select(c => $"{c.ContractNumber} {c.Status}").ToArray());
        Assert.Equal((TestActors.HqOfficer.Username, "Nghỉ bán"), (agent.Contracts[1].TerminatedBy, agent.Contracts[1].TerminationReason));
    }

    [Fact]
    public async Task Errors_map_to_400_404_and_409()
    {
        var invalid = await _hq.RegisterRetailAgentAsync(new RegisterRetailAgentRequest(
            " ", "", 0, new AgencyContractInput("", Today, Today.AddDays(-1))));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.Status);
        Assert.Equal(
            ["Code", "Contract.ContractNumber", "Contract.EndsOn", "ManagingCustodianId", "Name"],
            invalid.Errors!.Select(e => e.Field).Order(StringComparer.Ordinal).ToArray());
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.RegisterRetailAgentAsync(
            new RegisterRetailAgentRequest("DL-1", "An", TestIds.Missing))).Status);

        var id = await RegisterAsync("DL-1", "An", DepartmentA, "HD-1");
        var contractId = Assert.Single(Assert.Single(await SearchAsync()).Contracts).Id;
        Assert.Equal(HttpStatusCode.Conflict, (await _hq.RegisterRetailAgentAsync(
            new RegisterRetailAgentRequest("dl-1", "An", DepartmentA))).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await _hq.AddAgencyContractAsync(id, new AgencyContractInput("HD-1", Today))).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.AddAgencyContractAsync(
            id, new AgencyContractInput("HD-2", Today, Today.AddDays(-1)))).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.TerminateAgencyContractAsync(
            id, contractId, new TerminateAgencyContractRequest(Today.AddDays(-1), "x"))).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.TerminateAgencyContractAsync(
            id, contractId, new TerminateAgencyContractRequest(Today, " "))).Status);

        Assert.Equal(HttpStatusCode.NotFound, await _hq.UpdateRetailAgentAsync(TestIds.Missing, new UpdateRetailAgentRequest("An", DepartmentA)));
        Assert.Equal(HttpStatusCode.NotFound, (await _hq.AddAgencyContractAsync(TestIds.Missing, new AgencyContractInput("HD-3", Today))).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await _hq.TerminateAgencyContractAsync(
            TestIds.Missing, contractId, new TerminateAgencyContractRequest(Today, "x"))).Status);
    }

    [Fact]
    public async Task Reads_need_a_business_role_and_writes_need_custody_operator()
    {
        var id = await RegisterAsync("DL-1", "An", DepartmentA, "HD-1");
        var contractId = Assert.Single(Assert.Single(await SearchAsync()).Contracts).Id;
        var anonymous = new CustodyApiClient(Track(host.CreateAnonymousClient(_testDb)));
        var newUser = new CustodyApiClient(Track(host.CreateActorClient(_testDb, TestActors.UnonboardedUser)));
        var editor = new CustodyApiClient(Track(host.CreateActorClient(_testDb, TestActors.HqOfficer with
        {
            Roles = new HashSet<string> { "catalog_editor" },
        })));

        foreach (var (client, read, write) in new[]
        {
            (anonymous, HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized),
            (newUser, HttpStatusCode.Forbidden, HttpStatusCode.Forbidden),
            (editor, HttpStatusCode.OK, HttpStatusCode.Forbidden),
        })
        {
            Assert.Equal(read, (await client.ListRetailAgentsAsync()).Status);
            Assert.Equal(read, (await client.GetUsageReportAsync($"custodianId={Headquarters}&from=2026-12-01&to=2026-12-31")).Status);
            Assert.Equal(write, (await client.RegisterRetailAgentAsync(new RegisterRetailAgentRequest("DL-2", "B", DepartmentA))).Status);
            Assert.Equal(write, await client.UpdateRetailAgentAsync(id, new UpdateRetailAgentRequest("B", DepartmentA)));
            Assert.Equal(write, (await client.AddAgencyContractAsync(id, new AgencyContractInput("HD-2", Today))).Status);
            Assert.Equal(write, (await client.TerminateAgencyContractAsync(
                id, contractId, new TerminateAgencyContractRequest(Today, "x"))).Status);
        }
    }

    [Fact]
    public async Task Usage_report_query_errors_are_400()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.GetUsageReportAsync($"custodianId={Headquarters}&from=2026-12-01")).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.GetUsageReportAsync($"custodianId={Headquarters}&from=2026-12-02&to=2026-12-01")).Status);
        var report = (await _hq.GetUsageReportAsync($"custodianId={CompanyA}&from=2026-12-01&to=2026-12-31")).Data;
        Assert.Equal((CompanyA, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 31)), (report.CustodianId, report.From, report.To));
    }

    private HttpClient Track(HttpClient client)
    {
        _clients.Add(client);
        return client;
    }

    private async Task<long> RegisterAsync(string code, string name, long custodianId, string? contractNumber = null) =>
        (await _hq.RegisterRetailAgentAsync(new RegisterRetailAgentRequest(
            code, name, custodianId, contractNumber is null ? null : new AgencyContractInput(contractNumber, Today)))).Data;

    private async Task<IReadOnlyList<RetailAgentView>> SearchAsync(string query = "") =>
        (await _hq.ListRetailAgentsAsync(query)).Data.Items;
}

using System.Net;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using QLAC.Server.Tests.TypedClient;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class TemporaryDeclarationApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = new(2026, 12, 10);
    private static readonly DateTimeOffset IssuedAt = new(2026, 12, 11, 14, 0, 0, TimeSpan.FromHours(7));

    private PostgresTestDatabase _testDb = null!;
    private readonly List<HttpClient> _clients = [];
    private CustodyApiClient _hq = null!;
    private long _templateId;
    private long _unitId;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        var hqHttp = Track(host.CreateActorClient(_testDb, TestActors.SystemOperator with { Username = TestActors.HqOfficer.Username }));
        _hq = new CustodyApiClient(hqHttp);

        long schemaId;
        await using (var db = _testDb.CreateCatalogContext())
        {
            var unit = new PackagingUnit { Name = "Declaration unit" };
            var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "TA-", Suffix = "/25", SequenceLength = 4 };
            db.AddRange(unit, schema);
            await db.SaveChangesAsync();
            (_unitId, schemaId) = (unit.Id, schema.Id);
        }

        _templateId = (await new CatalogApiClient(hqHttp).CreateTemplateAsync(new CreateCertificateTemplateRequest(
            "TD-API", 1, "Declaration API", "QD-TD", new DateOnly(2026, 12, 1), "HQ_SHARED", _unitId, _unitId,
            "SERIALIZED", 1, "BLANK", schemaId))).Data;
        Assert.Equal(HttpStatusCode.Created, (await _hq.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Headquarters, Day, null,
            [new StockReceiptLineInput(_templateId, 20, _unitId, 1000m, await _testDb.AddPrintBatchAsync(_templateId, 20, Serial(1), Serial(20)), Serial(1), Serial(20))]))).Status);
        var allocation = await AllocateAsync(Headquarters, CompanyA, 1, 20);
        Assert.Equal(HttpStatusCode.NoContent, await _hq.ConfirmAllocationAsync(
            allocation.Data, new ConfirmAllocationReceiptRequest(CompanyA)));
        await using var custody = _testDb.CreateCustodyContext();
        await custody.Allocations.ExecuteUpdateAsync(
            a => a.SetProperty(x => x.ConfirmedAt, IssuedAt.AddDays(-1).ToUniversalTime()));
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
    public async Task Http_flow_stamps_the_signed_in_user_and_finds_the_serial()
    {
        var created = await DeclareAsync(5, 5);
        Assert.Equal(HttpStatusCode.Created, created.Status);
        Assert.Equal($"/api/v1/custody/temporary-declarations/{created.Data}", created.Location);

        var declaration = (await _hq.GetTemporaryDeclarationAsync(created.Data)).Data;
        Assert.Equal(("RECORDED", TestActors.HqOfficer.Username, IssuedAt), (declaration.Status, declaration.RecordedBy, declaration.IssuedAt));
        var match = Assert.Single((await _hq.FindSerialAsync(Serial(5))).Data);
        Assert.Equal((CompanyA, "ISSUED", "PHONE"), (match.Holding.CustodianId, match.Holding.Status, match.Declaration!.Source));

        Assert.Equal(HttpStatusCode.NoContent, (await _hq.CancelTemporaryDeclarationAsync(
            created.Data, new CancelTemporaryDeclarationRequest(Headquarters, "Nhầm số"))).Status);
        Assert.Empty((await _hq.ListTemporaryDeclarationsAsync(new ListTemporaryDeclarations(CompanyA, "RECORDED"))).Data);
        Assert.Empty((await _hq.ListTemporaryDeclarationsAsync(new ListTemporaryDeclarations(CompanyB))).Data);
        Assert.Equal(TestActors.HqOfficer.Username, Assert.Single((await _hq.ListTemporaryDeclarationsAsync(
            new ListTemporaryDeclarations(CompanyA, "CANCELLED"))).Data).CancelledBy);
        Assert.Equal("AVAILABLE", Assert.Single((await _hq.FindSerialAsync(Serial(5))).Data).Holding.Status);
    }

    [Fact]
    public async Task Errors_map_to_400_404_and_409()
    {
        var invalid = await _hq.RecordTemporaryDeclarationAsync(new RecordTemporaryDeclarationRequest(
            0, 0, DateTimeOffset.UtcNow.AddHours(1), "BANG_KE", []));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.Status);
        Assert.Equal(
            ["DeclaringCustodianId", "HolderCustodianId", "IssuedAt", "Lines", "Source"],
            invalid.Errors!.Select(e => e.Field).Distinct().Order(StringComparer.Ordinal).ToArray());

        var tooEarly = await _hq.RecordTemporaryDeclarationAsync(Request(5, 5) with { IssuedAt = IssuedAt.AddDays(-2) });
        Assert.Equal(HttpStatusCode.Conflict, tooEarly.Status);
        Assert.Contains("Check the issue date", tooEarly.Message);

        var id = (await DeclareAsync(5, 5)).Data;
        Assert.Equal(HttpStatusCode.Conflict, (await DeclareAsync(5, 6)).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await _hq.CancelTemporaryDeclarationAsync(
            id, new CancelTemporaryDeclarationRequest(Headquarters, " "))).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await _hq.CancelTemporaryDeclarationAsync(
            id, new CancelTemporaryDeclarationRequest(CompanyA, "x"))).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await _hq.CancelTemporaryDeclarationAsync(
            TestIds.Missing, new CancelTemporaryDeclarationRequest(Headquarters, "x"))).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await _hq.GetTemporaryDeclarationAsync(TestIds.Missing)).Status);
    }

    [Fact]
    public async Task Declaration_endpoints_need_a_session_and_writes_need_custody_operator()
    {
        var id = (await DeclareAsync(5, 5)).Data;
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
            Assert.Equal(read, (await client.ListTemporaryDeclarationsAsync()).Status);
            Assert.Equal(read, (await client.GetTemporaryDeclarationAsync(id)).Status);
            Assert.Equal(read, (await client.FindSerialAsync(Serial(5))).Status);
            Assert.Equal(write, (await client.RecordTemporaryDeclarationAsync(Request(6, 6))).Status);
            Assert.Equal(write, (await client.CancelTemporaryDeclarationAsync(
                id, new CancelTemporaryDeclarationRequest(Headquarters, "x"))).Status);
        }
    }

    [Fact]
    public async Task Declaring_a_serial_that_is_being_allocated_at_the_same_time_gets_409()
    {
        ApiResult<long> winner = null!;
        host.CustodySaveRace.RunBeforeNextSave(async () => winner = await AllocateAsync(CompanyA, DepartmentA, 5, 5));
        var loser = await DeclareAsync(5, 5);

        Assert.Equal((HttpStatusCode.Created, HttpStatusCode.Conflict), (winner.Status, loser.Status));
        Assert.Equal("IN_TRANSIT", Assert.Single((await _hq.FindSerialAsync(Serial(5))).Data).Holding.Status);
        Assert.Empty((await _hq.ListTemporaryDeclarationsAsync()).Data);
    }

    private static string Serial(int sequence) => $"TA-{sequence:0000}/25";

    private HttpClient Track(HttpClient client)
    {
        _clients.Add(client);
        return client;
    }

    private RecordTemporaryDeclarationRequest Request(int from, int to) => new(
        Headquarters, CompanyA, IssuedAt, IssuanceSource.Phone,
        [new TemporaryDeclarationLineInput(_templateId, null, Serial(from), Serial(to))]);

    private Task<ApiResult<long>> DeclareAsync(int from, int to) =>
        _hq.RecordTemporaryDeclarationAsync(Request(from, to));

    private Task<ApiResult<long>> AllocateAsync(long from, long to, int serialFrom, int serialTo) =>
        _hq.CreateAllocationAsync(new CreateAllocationRequest(from, to, Day, null,
            [new AllocationLineInput(_templateId, 1, _unitId, Serial(serialFrom), Serial(serialTo))]));
}

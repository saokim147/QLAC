using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Commands;
using Wolverine;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public sealed class CustodyPermissionTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private const string Role = "narrow";
    private const long Missing = TestIds.Missing;
    private static readonly DateOnly Day = new(2026, 12, 10);
    private static readonly DateTimeOffset IssuedAt = new(2026, 12, 10, 9, 0, 0, TimeSpan.Zero);

    private static readonly WriteCase[] Writes =
    [
        Creates(Permissions.StockReceive, "stock-receipts",
            new RecordStockReceiptRequest(CompanyA, Day, null, [new StockReceiptLineInput(Missing, 1, Missing, 0, Missing)])),
        Creates(Permissions.StockRequest, "allocation-requests",
            new SubmitAllocationRequest(CompanyA, Day, [new AllocationRequestLineInput(Missing, 1)])),
        Steps(Permissions.StockRequest, "allocation-requests/{0}/withdraw",
            new CloseAllocationRequestBody(CompanyA, "x"), new WithdrawAllocationRequest(Missing, CompanyA, "x")),
        Steps(Permissions.StockAllocate, "allocation-requests/{0}/reject",
            new CloseAllocationRequestBody(CompanyA, "x"), new RejectAllocationRequest(Missing, CompanyA, "x")),
        Creates(Permissions.StockAllocate, "allocations",
            new CreateAllocationRequest(CompanyA, DepartmentA, Day, null, [new AllocationLineInput(Missing, 1, Missing)])),
        Steps(Permissions.StockAllocate, "allocations/{0}/adjust", Adjustment, new AdjustAllocation(Missing, Adjustment)),
        Steps(Permissions.StockConfirm, "allocations/{0}/confirm",
            new ConfirmAllocationReceiptRequest(CompanyA), new ConfirmAllocationReceipt(Missing, CompanyA)),
        Creates(Permissions.StockRecall, "recalls",
            new CreateRecallRequest(CompanyA, DepartmentA, Day, "x", [new RecallLineInput(Missing, 1)])),
        Steps(Permissions.StockRecall, "recalls/{0}/return", Return, new ReturnRecall(Missing, Return)),
        Steps(Permissions.StockRecall, "recalls/{0}/confirm", new ConfirmRecallRequest(CompanyA), new ConfirmRecall(Missing, CompanyA)),
        Steps(Permissions.StockRecall, "recalls/{0}/send-back", Reason, new SendBackRecall(Missing, CompanyA, "x")),
        Steps(Permissions.StockRecall, "recalls/{0}/cancel", Reason, new CancelRecall(Missing, CompanyA, "x")),
        Steps(Permissions.StockRecall, "recalls/{0}/reject", Reason, new RejectRecall(Missing, CompanyA, "x")),
        Creates(Permissions.SalesDeclare, "temporary-declarations",
            new RecordTemporaryDeclarationRequest(CompanyA, CompanyA, IssuedAt, "PHONE", [new TemporaryDeclarationLineInput(Missing, 1)])),
        Steps(Permissions.SalesDeclare, "temporary-declarations/{0}/cancel",
            new CancelTemporaryDeclarationRequest(CompanyA, "x"), new CancelTemporaryDeclaration(Missing, CompanyA, "x")),
        Creates(Permissions.LossReport, "loss-reports",
            new RecordLossReportRequest("LOST", CompanyA, Day, "x", [new LossReportLineInput(Missing, 1)])),
        Steps(Permissions.LossApprove, "loss-reports/{0}/approve",
            new ApproveLossReportRequest(CompanyA), new ApproveLossReport(Missing, CompanyA)),
        Steps(Permissions.LossApprove, "loss-reports/{0}/reject",
            new RejectLossReportRequest(CompanyA, "x"), new RejectLossReport(Missing, CompanyA, "x")),
        Creates(Permissions.AgentStockTransfer, "agent-transfers",
            new RecordAgentTransferRequest("TO_AGENT", CompanyA, Missing, Day, [new AgentTransferLineInput(Missing, 1)])),
        Creates(Permissions.AgentsManage, "retail-agents", new RegisterRetailAgentRequest("DL", "An", Missing)),
        Steps(Permissions.AgentsManage, "retail-agents/{0}",
            new UpdateRetailAgentRequest("An", CompanyA), new UpdateRetailAgent(Missing, "An", CompanyA), HttpMethod.Put),
        Steps(Permissions.AgentsManage, "retail-agents/{0}/contracts",
            Contract, new AddAgencyContract(Missing, Contract)),
        Steps(Permissions.AgentsManage, "retail-agents/{0}/contracts/{0}/terminate",
            new TerminateAgencyContractRequest(Day, "x"), new TerminateAgencyContract(Missing, Missing, Day, "x")),
    ];

    private PostgresTestDatabase _testDb = null!;

    private static AdjustAllocationRequest Adjustment => new(2, 101, "x", [new AllocationLineInput(Missing, 1, Missing)]);

    private static ReturnRecallRequest Return => new(2, Day, [new RecallReturnLineInput(Missing, 1)]);

    private static RecallReasonRequest Reason => new(CompanyA, "x");

    private static AgencyContractInput Contract => new("HD", Day);

    public async Task InitializeAsync() => _testDb = await PostgresTestDatabase.CreateSeededAsync();

    public async Task DisposeAsync()
    {
        host.RoleMatrix = null;
        await _testDb.DisposeAsync();
    }

    [Fact]
    public void Every_custody_write_endpoint_is_listed_here()
    {
        using var client = host.CreateAnonymousClient(_testDb);
        var endpoints = host.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText!.Contains("/custody/", StringComparison.Ordinal))
            .Where(e => e.Metadata.GetMetadata<HttpMethodMetadata>()!.HttpMethods[0] != "GET")
            .Select(e => e.Metadata.GetOrderedMetadata<IAuthorizeData>()[^1].Policy!)
            .Order(StringComparer.Ordinal);

        Assert.Equal(Writes.Select(w => w.Permission).Order(StringComparer.Ordinal), endpoints);
    }

    [Fact]
    public async Task The_named_permission_alone_reaches_past_every_check()
    {
        foreach (var write in Writes)
        {
            using var client = ClientWith([write.Permission]);
            var status = await SendAsync(client, write);
            Assert.True(status is HttpStatusCode.NotFound or HttpStatusCode.BadRequest or HttpStatusCode.Conflict,
                $"{write.Path} with only {write.Permission} returned {status}");
        }
    }

    [Fact]
    public async Task Every_other_permission_together_is_refused_by_the_endpoint_and_by_the_handler()
    {
        foreach (var write in Writes)
        {
            string[] others = [.. Permissions.All.Except([write.Permission])];
            using var client = ClientWith(others);
            Assert.True(await SendAsync(client, write) == HttpStatusCode.Forbidden, $"{write.Path} without {write.Permission}");

            await using var scope = host.Services.CreateAsyncScope();
            scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>().Current = ActorWith(others);
            var refusal = await Record.ExceptionAsync(
                () => scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync(write.Message));
            Assert.True(refusal is ForbiddenAccessException, $"{write.Message.GetType().Name} without {write.Permission}: {refusal}");
        }
    }

    [Fact]
    public async Task A_role_without_permissions_reads_but_never_writes()
    {
        using var client = ClientWith([]);

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/custody/custodians/{CompanyA}/stock")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/catalog/print-batches/all")).StatusCode);
        foreach (var write in Writes)
        {
            Assert.Equal(HttpStatusCode.Forbidden, await SendAsync(client, write));
        }
    }

    private static WriteCase Creates(string permission, string path, object message) =>
        new(permission, HttpMethod.Post, path, message, message);

    private static WriteCase Steps(string permission, string path, object body, object message, HttpMethod? method = null) =>
        new(permission, method ?? HttpMethod.Post, string.Format(path, Missing), body, message);

    private static async Task<HttpStatusCode> SendAsync(HttpClient client, WriteCase write)
    {
        using var request = new HttpRequestMessage(write.Method, $"/api/v1/custody/{write.Path}")
        {
            Content = JsonContent.Create(write.Body, write.Body.GetType()),
        };
        return (await client.SendAsync(request)).StatusCode;
    }

    private HttpClient ClientWith(string[] permissions) => host.CreateActorClient(_testDb, ActorWith(permissions));

    private ActorContext ActorWith(string[] permissions)
    {
        host.RoleMatrix = TestRoleMatrix.Of((Role, [.. permissions.Select(p => new PermissionGrant(p, p == Permissions.StockView ? Reach.All : Reach.Own))]));
        return TestActors.CompanyAOperator with { Roles = new HashSet<string> { Role }, RoleMatrix = host.RoleMatrix };
    }

    private sealed record WriteCase(string Permission, HttpMethod Method, string Path, object Body, object Message);
}

using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class VoucherCodeTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly DateOnly Day = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
    private static readonly string Year = Day.ToString("yy");

    private ModuleTestDatabase _database = null!;
    private long _unitId;
    private long _templateId;
    private long _batchId;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Tờ" };
        await _database.SeedCatalogAsync(unit);
        _unitId = unit.Id;
        _templateId = await InvokeAsync<long>(new CreateCertificateTemplateRequest(
            "VC", 1, "Voucher codes", "QD-VC", new DateOnly(2026, 12, 1), "HQ_SHARED", _unitId, _unitId, "QUANTITY", 1, "BLANK"));
        _batchId = await _database.AddPrintBatchAsync(_templateId, 1000);
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Each_kind_of_voucher_numbers_itself()
    {
        Assert.Equal($"PN{Year}0001", await ReceiveAsync());
        Assert.Equal($"PN{Year}0002", await ReceiveAsync());

        var allocationId = await AllocateAsync(10);
        Assert.Equal($"CP{Year}0001", (await InvokeAsync<Allocation>(new GetAllocation(allocationId))).Code);
        Assert.True(await InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, CompanyA)));

        await InvokeAsync<long>(new SubmitAllocationRequest(
            CompanyA, Day, [new AllocationRequestLineInput(_templateId, 1)]));
        Assert.Equal($"DN{Year}0001", Assert.Single(await InvokeAsync<AllocationRequest[]>(new ListAllocationRequests())).Code);

        var agentId = await InvokeAsync<long>(new RegisterRetailAgentRequest(
            "DL-VC", "Agent", CompanyA, new AgencyContractInput("HD-VC", Day)));
        var transferId = await InvokeAsync<long>(new RecordAgentTransferRequest(
            AgentTransferDirection.ToAgent, CompanyA, agentId, Day, [new AgentTransferLineInput(_templateId, 1)]));
        Assert.Equal($"GDL{Year}0001", (await InvokeAsync<AgentTransfer>(new GetAgentTransfer(transferId))).Code);

        var recallId = await InvokeAsync<long>(new CreateRecallRequest(
            Headquarters, CompanyA, Day, "Dư tồn", [new RecallLineInput(_templateId, 1)]));
        Assert.Equal($"TH{Year}0001", (await InvokeAsync<Recall>(new GetRecall(recallId))).Code);
    }

    [Fact]
    public async Task Numbering_skips_a_code_typed_before_codes_were_automatic()
    {
        await using (var db = _database.CreateCustodyContext())
        {
            db.StockReceipts.Add(new StockReceipt
            {
                Code = $"PN{Year}0001", ReceivingCustodianId = Headquarters, ReceivedOn = Day, RecordedBy = "hq"
            });
            await db.SaveChangesAsync();
        }

        Assert.Equal($"PN{Year}0002", await ReceiveAsync());
    }

    [Fact]
    public async Task A_refused_voucher_leaves_no_gap_in_the_numbering()
    {
        await ReceiveAsync();
        await Assert.ThrowsAsync<CustodyConflictException>(() => AllocateAsync(21));

        var allocationId = await AllocateAsync(20);
        Assert.Equal($"CP{Year}0001", (await InvokeAsync<Allocation>(new GetAllocation(allocationId))).Code);
    }

    [Fact]
    public async Task Receipts_recorded_at_the_same_time_get_different_codes()
    {
        var codes = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => ReceiveAsync()));
        Assert.Equal(Enumerable.Range(1, 5).Select(n => $"PN{Year}{n:0000}"), codes.Order());
    }

    private async Task<string> ReceiveAsync()
    {
        var id = await InvokeAsync<long>(new RecordStockReceiptRequest(
            Headquarters, Day, null, [new StockReceiptLineInput(_templateId, 20, _unitId, 1m, _batchId)]));
        return (await InvokeAsync<StockReceipt>(new GetStockReceipt(id))).Code;
    }

    private Task<long> AllocateAsync(int quantity) => InvokeAsync<long>(new CreateAllocationRequest(
        Headquarters, CompanyA, Day, null, [new AllocationLineInput(_templateId, quantity, _unitId)]));

    private async Task<T> InvokeAsync<T>(object message)
    {
        await using var scope = _database.CreateScope();
        return await scope.InvokeAsync<T>(message);
    }
}

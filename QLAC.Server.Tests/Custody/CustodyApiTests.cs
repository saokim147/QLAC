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

public class CustodyApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private PostgresTestDatabase _testDb = null!;
    private HttpClient _http = null!;
    private CatalogApiClient _catalog = null!;
    private CustodyApiClient _custody = null!;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _http = host.UseDatabase(_testDb);
        _catalog = new CatalogApiClient(_http);
        _custody = new CustodyApiClient(_http);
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
    public async Task End_to_end_http_flow_creates_receipt_allocates_filters_and_confirms_stock()
    {
        var (unitId, printerId, schemaId) = await SeedCatalogReferencesAsync();

        var template = await _catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "API-67M",
            Version: 1,
            Name: "API Motorbike Certificate",
            PromulgationDecision: "QD-API-01",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "SERIALIZED",
            PlyCount: 2,
            ContentMode: "WITH_CONTENT",
            SerialSchemaId: schemaId));
        Assert.Equal(HttpStatusCode.Created, template.Status);
        var templateId = template.Data;

        var batch = await _catalog.RecordPrintBatchAsync(new WritePrintBatchRequest(
            PrinterId: printerId,
            PrintedOn: new DateOnly(2026, 12, 5),
            Quantity: 5,
            QuantityUnitId: unitId,
            UnitCost: 4000m,
            Currency: "VND",
            TemplateId: templateId,
            SerialFrom: "API-0001",
            SerialTo: "API-0050"));
        Assert.Equal(HttpStatusCode.Created, batch.Status);
        var batchId = batch.Data;

        var receipt = await _custody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Code: "PN-API-01",
            ReceivingCustodianId: Headquarters,
            ReceivedOn: new DateOnly(2026, 12, 6),
            RecordedBy: "hq.user",
            Lines:
            [
                new StockReceiptLineInput(
                    TemplateId: templateId,
                    Quantity: 5,
                    PackagingUnitId: unitId,
                    UnitPrice: 4000m,
                    PrintBatchId: batchId,
                    SerialFrom: "API-0001",
                    SerialTo: "API-0050")
            ],
            AttachmentRef: "scan-pn-01.pdf"));
        Assert.Equal(HttpStatusCode.Created, receipt.Status);
        var receiptId = receipt.Data;
        Assert.Equal($"/api/v1/custody/stock-receipts/{receiptId}", receipt.Location);

        var getReceipt = await _custody.GetStockReceiptAsync(receiptId);
        Assert.Equal("PN-API-01", getReceipt.Data.Code);
        Assert.Equal(50, Assert.Single(getReceipt.Data.Lines).SerialCount);

        var request = await _custody.SubmitAllocationRequestAsync(new SubmitAllocationRequest(
            "DN-API-01", CompanyA, new DateOnly(2026, 12, 6), [new AllocationRequestLineInput(templateId, 40)], "AG-99", "Gấp"));
        Assert.Equal(HttpStatusCode.Created, request.Status);
        Assert.Equal($"/api/v1/custody/allocation-requests/{request.Data}", request.Location);
        var refused = await _custody.SubmitAllocationRequestAsync(new SubmitAllocationRequest(
            "DN-API-02", CompanyA, new DateOnly(2026, 12, 6), [new AllocationRequestLineInput(templateId, 5)]));
        Assert.Equal(HttpStatusCode.NoContent,
            (await _custody.CloseAllocationRequestAsync(refused.Data, "reject", new(Headquarters, "Chưa quyết toán"))).Status);
        Assert.Equal(HttpStatusCode.Conflict,
            (await _custody.CloseAllocationRequestAsync(refused.Data, "withdraw", new(CompanyA, "x"))).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await _custody.CloseAllocationRequestAsync(TestIds.Missing, "reject", new(Headquarters, "x"))).Status);
        Assert.Equal("DN-API-01", Assert.Single((await _custody.ListAllocationRequestsAsync(
            new ListAllocationRequests(SuperiorCustodianId: Headquarters, Status: "REQUESTED"))).Data).Code);

        var allocation = await _custody.CreateAllocationAsync(new CreateAllocationRequest(
            Code: "CP-API-01",
            AllocationRequestId: request.Data,
            FromCustodianId: Headquarters,
            ToCustodianId: CompanyA,
            AllocatedOn: new DateOnly(2026, 12, 7),
            RecordedBy: "amo.user",
            ReceivingAgentCode: "AG-99",
            Lines:
            [
                new AllocationLineInput(
                    TemplateId: templateId,
                    Quantity: 2,
                    PackagingUnitId: unitId,
                    SerialFrom: "API-0011",
                    SerialTo: "API-0030")
            ]));
        Assert.Equal(HttpStatusCode.Created, allocation.Status);
        var allocationId = allocation.Data;
        var answered = (await _custody.GetAllocationRequestAsync(request.Data)).Data;
        Assert.Equal(("ALLOCATED", "Gấp", allocationId), (answered.Status, answered.Note, answered.Allocation!.Id));

        var pendingForRecipient = (await _custody.ListAllocationsAsync(
            new ListAllocations(ToCustodianId: CompanyA, Status: "PENDING_CONFIRMATION"))).Data;
        var pendingItem = Assert.Single(pendingForRecipient);
        Assert.Equal((allocationId, "CP-API-01", "AG-99"),
            (pendingItem.Id, pendingItem.Code, pendingItem.ReceivingAgentCode));

        var confirmedBefore = (await _custody.ListAllocationsAsync(
            new ListAllocations(ToCustodianId: CompanyA, Status: "CONFIRMED"))).Data;
        Assert.Empty(confirmedBefore);

        var adjustment = new AdjustAllocationRequest(
            Headquarters, CompanyA, "Đổi đại lý", [new AllocationLineInput(templateId, 20, unitId, "API-0011", "API-0030")], "DL-02");
        Assert.Equal(HttpStatusCode.NoContent, (await _custody.AdjustAllocationAsync(allocationId, adjustment)).Status);
        var adjusted = (await _custody.GetAllocationAsync(allocationId)).Data;
        Assert.Equal(("DL-02", "Đổi đại lý"), (adjusted.ReceivingAgentCode, Assert.Single(adjusted.Adjustments).Reason));

        Assert.Equal(HttpStatusCode.NoContent, await _custody.ConfirmAllocationAsync(
            allocationId,
            new ConfirmAllocationReceiptRequest(ConfirmedByCustodianId: CompanyA, ConfirmedBy: "recipient.user")));
        Assert.Equal(HttpStatusCode.Conflict, (await _custody.AdjustAllocationAsync(allocationId, adjustment)).Status);

        var senderStock = (await _custody.GetCustodianStockAsync(Headquarters)).Data;
        Assert.Equal(
            [("API-0001", "API-0010", "AVAILABLE"), ("API-0031", "API-0050", "AVAILABLE")],
            senderStock.SerialHoldings.Select(h => (h.SerialFrom, h.SerialTo, h.Status)).ToArray());

        var recipientStock = (await _custody.GetCustodianStockAsync(CompanyA)).Data;
        var transferred = Assert.Single(recipientStock.SerialHoldings);
        Assert.Equal(("API-0011", "API-0030", "AVAILABLE"),
            (transferred.SerialFrom, transferred.SerialTo, transferred.Status));
    }

    [Fact]
    public async Task Http_endpoints_map_fluent_validation_conflicts_and_missing_resources_to_api_responses()
    {
        var (unitId, _, schemaId) = await SeedCatalogReferencesAsync();

        var template = await _catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "API-ERR",
            Version: 1,
            Name: "Error Mapping Template",
            PromulgationDecision: "QD-ERR",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "SERIALIZED",
            PlyCount: 1,
            ContentMode: "BLANK",
            SerialSchemaId: schemaId));
        var templateId = template.Data;

        var badReceipt = await _custody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Code: "",
            ReceivingCustodianId: 0,
            ReceivedOn: new DateOnly(2026, 12, 6),
            RecordedBy: "",
            Lines: []));
        Assert.Equal(HttpStatusCode.BadRequest, badReceipt.Status);
        Assert.Contains(badReceipt.Errors!, e => e.Field == "Code");
        Assert.Contains(badReceipt.Errors!, e => e.Field == "Lines");

        var badAlloc = await _custody.CreateAllocationAsync(new CreateAllocationRequest(
            Code: "CP-BAD",
            FromCustodianId: Headquarters,
            ToCustodianId: Headquarters,
            AllocatedOn: new DateOnly(2026, 12, 7),
            RecordedBy: "amo",
            Lines:
            [
                new AllocationLineInput(
                    TemplateId: templateId,
                    Quantity: 1,
                    PackagingUnitId: unitId,
                    SerialFrom: "API-0001",
                    SerialTo: null)
            ]));
        Assert.Equal(HttpStatusCode.BadRequest, badAlloc.Status);
        Assert.Contains(badAlloc.Errors!, e => e.Field == "ToCustodianId");
        Assert.Contains(badAlloc.Errors!, e => e.Field.Contains("SerialFrom", StringComparison.Ordinal));

        var badAdjustment = await _custody.AdjustAllocationAsync(TestIds.Missing, new AdjustAllocationRequest(0, CompanyA, "", []));
        Assert.Equal(HttpStatusCode.BadRequest, badAdjustment.Status);
        Assert.Superset(new HashSet<string> { "ActingCustodianId", "Reason", "Lines" },
            badAdjustment.Errors!.Select(e => e.Field).ToHashSet());
        Assert.Equal(HttpStatusCode.NotFound, (await _custody.AdjustAllocationAsync(TestIds.Missing, new AdjustAllocationRequest(
            Headquarters, CompanyA, "x", [new AllocationLineInput(templateId, 1, unitId)]))).Status);

        Assert.Equal(HttpStatusCode.BadRequest, await _custody.ConfirmAllocationAsync(
            TestIds.Missing,
            new ConfirmAllocationReceiptRequest(ConfirmedByCustodianId: 0)));

        Assert.Equal(HttpStatusCode.NotFound, (await _custody.GetStockReceiptAsync(TestIds.Missing)).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await _custody.GetAllocationAsync(TestIds.Missing)).Status);
        Assert.Equal(HttpStatusCode.NotFound, await _custody.ConfirmAllocationAsync(
            TestIds.Missing,
            new ConfirmAllocationReceiptRequest(ConfirmedByCustodianId: CompanyA, ConfirmedBy: "user.2")));

        var validReceipt = new RecordStockReceiptRequest(
            Code: "PN-UNIQ-01",
            ReceivingCustodianId: Headquarters,
            ReceivedOn: new DateOnly(2026, 12, 6),
            RecordedBy: "hq",
            Lines:
            [
                new StockReceiptLineInput(
                    TemplateId: templateId,
                    Quantity: 1,
                    PackagingUnitId: unitId,
                    UnitPrice: 100m,
                    SerialFrom: "API-0001",
                    SerialTo: "API-0010")
            ]);
        Assert.Equal(HttpStatusCode.Created, (await _custody.RecordStockReceiptAsync(validReceipt)).Status);

        var dupCode = await _custody.RecordStockReceiptAsync(validReceipt with
        {
            Lines =
            [
                new StockReceiptLineInput(
                    TemplateId: templateId,
                    Quantity: 1,
                    PackagingUnitId: unitId,
                    UnitPrice: 100m,
                    SerialFrom: "API-0011",
                    SerialTo: "API-0020")
            ]
        });
        Assert.Equal(HttpStatusCode.Conflict, dupCode.Status);

        var unownedAlloc = await _custody.CreateAllocationAsync(new CreateAllocationRequest(
            Code: "CP-UNOWNED",
            FromCustodianId: Headquarters,
            ToCustodianId: CompanyA,
            AllocatedOn: new DateOnly(2026, 12, 7),
            RecordedBy: "hq",
            Lines:
            [
                new AllocationLineInput(
                    TemplateId: templateId,
                    Quantity: 1,
                    PackagingUnitId: unitId,
                    SerialFrom: "API-0011",
                    SerialTo: "API-0020")
            ]));
        Assert.Equal(HttpStatusCode.Conflict, unownedAlloc.Status);

        var savedAllocations = (await _custody.ListAllocationsAsync()).Data;
        Assert.Empty(savedAllocations);
    }

    private async Task<(long UnitId, long PrinterId, long SchemaId)> SeedCatalogReferencesAsync()
    {
        using var scope = host.Services.CreateScope();
        var catalogDb = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
        var unit = new PackagingUnit { Name = "Book" };
        var printer = new Printer { Name = "API Printer", TaxCode = $"03{Guid.NewGuid():N}"[..12] };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "API-", SequenceLength = 4 };
        catalogDb.AddRange(unit, printer, schema);
        await catalogDb.SaveChangesAsync();
        return (unit.Id, printer.Id, schema.Id);
    }
}

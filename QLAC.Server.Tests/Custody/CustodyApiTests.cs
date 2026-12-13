using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Handlers;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Handlers;
using QLAC.Server.Modules.Custody.Repository;
using Xunit;

namespace QLAC.Server.Tests.Custody;

public class CustodyApiTests
{
    [Fact]
    public async Task End_to_end_http_flow_creates_receipt_allocates_filters_and_confirms_stock()
    {
        if (await ContainerTestRunner.TryRunInContainerAsync(typeof(CustodyApiTests), nameof(End_to_end_http_flow_creates_receipt_allocates_filters_and_confirms_stock)))
        {
            return;
        }

        var dbPath = NewTempDbPath();
        try
        {
            await using var factory = CreateFactory(dbPath);
            using var client = factory.CreateClient();
            Assert.True(File.Exists(dbPath));

            var (unitId, printerId, schemaId) = await SeedCatalogReferencesAsync(factory);

            var templateRes = await client.PostAsJsonAsync("/api/catalog/certificate-templates",
                new CreateCertificateTemplateRequest(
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
            Assert.Equal(HttpStatusCode.Created, templateRes.StatusCode);
            var templateId = (await templateRes.Content.ReadFromJsonAsync<ApiResponse<long>>())!.Data;

            var batchRes = await client.PostAsJsonAsync("/api/catalog/print-batches",
                new WritePrintBatchRequest(
                    PrinterId: printerId,
                    PrintedOn: new DateOnly(2026, 12, 5),
                    Quantity: 5,
                    QuantityUnitId: unitId,
                    UnitCost: 4000m,
                    Currency: "VND",
                    TemplateId: templateId,
                    SerialFrom: "API-0001",
                    SerialTo: "API-0050"));
            Assert.Equal(HttpStatusCode.Created, batchRes.StatusCode);
            var batchId = (await batchRes.Content.ReadFromJsonAsync<ApiResponse<long>>())!.Data;

            var receiptRes = await client.PostAsJsonAsync("/api/custody/stock-receipts",
                new RecordStockReceiptRequest(
                    Code: "PN-API-01",
                    ReceivingCustodianId: 1,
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
            Assert.Equal(HttpStatusCode.Created, receiptRes.StatusCode);
            var receiptId = (await receiptRes.Content.ReadFromJsonAsync<ApiResponse<long>>())!.Data;
            Assert.Equal($"/api/custody/stock-receipts/{receiptId}", receiptRes.Headers.Location?.OriginalString);

            var getReceipt = await client.GetFromJsonAsync<ApiResponse<StockReceipt>>($"/api/custody/stock-receipts/{receiptId}");
            Assert.NotNull(getReceipt?.Data);
            Assert.Equal("PN-API-01", getReceipt.Data.Code);
            Assert.Equal(50, Assert.Single(getReceipt.Data.Lines).SerialCount);

            var allocRes = await client.PostAsJsonAsync("/api/custody/allocations",
                new CreateAllocationRequest(
                    Code: "CP-API-01",
                    FromCustodianId: 1,
                    ToCustodianId: 2,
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
            Assert.Equal(HttpStatusCode.Created, allocRes.StatusCode);
            var allocationId = (await allocRes.Content.ReadFromJsonAsync<ApiResponse<long>>())!.Data;

            var pendingForRecipient = await client.GetFromJsonAsync<ApiResponse<Allocation[]>>(
                "/api/custody/allocations?toCustodianId=2&status=PENDING_CONFIRMATION");
            var pendingItem = Assert.Single(pendingForRecipient!.Data!);
            Assert.Equal((allocationId, "CP-API-01", "AG-99"),
                (pendingItem.Id, pendingItem.Code, pendingItem.ReceivingAgentCode));

            var confirmedBefore = await client.GetFromJsonAsync<ApiResponse<Allocation[]>>(
                "/api/custody/allocations?toCustodianId=2&status=CONFIRMED");
            Assert.Empty(confirmedBefore!.Data!);

            var confirmRes = await client.PostAsJsonAsync(
                $"/api/custody/allocations/{allocationId}/confirm",
                new ConfirmAllocationReceiptRequest(ConfirmedByCustodianId: 2, ConfirmedBy: "recipient.user"));
            Assert.Equal(HttpStatusCode.NoContent, confirmRes.StatusCode);

            var senderStock = (await client.GetFromJsonAsync<ApiResponse<CustodianStock>>("/api/custody/custodians/1/stock"))!.Data!;
            Assert.Equal(
                [("API-0001", "API-0010", "AVAILABLE"), ("API-0031", "API-0050", "AVAILABLE")],
                senderStock.SerialHoldings.Select(h => (h.SerialFrom, h.SerialTo, h.Status)).ToArray());

            var recipientStock = (await client.GetFromJsonAsync<ApiResponse<CustodianStock>>("/api/custody/custodians/2/stock"))!.Data!;
            var transferred = Assert.Single(recipientStock.SerialHoldings);
            Assert.Equal(("API-0011", "API-0030", "AVAILABLE"),
                (transferred.SerialFrom, transferred.SerialTo, transferred.Status));
        }
        finally
        {
            DeleteDbFiles(dbPath);
        }
    }

    [Fact]
    public async Task Http_endpoints_map_fluent_validation_conflicts_and_missing_resources_to_api_responses()
    {
        if (await ContainerTestRunner.TryRunInContainerAsync(typeof(CustodyApiTests), nameof(Http_endpoints_map_fluent_validation_conflicts_and_missing_resources_to_api_responses)))
        {
            return;
        }

        var dbPath = NewTempDbPath();
        try
        {
            await using var factory = CreateFactory(dbPath);
            using var client = factory.CreateClient();

            var (unitId, _, schemaId) = await SeedCatalogReferencesAsync(factory);

            var templateRes = await client.PostAsJsonAsync("/api/catalog/certificate-templates",
                new CreateCertificateTemplateRequest(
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
            var templateId = (await templateRes.Content.ReadFromJsonAsync<ApiResponse<long>>())!.Data;

            // 1. FluentValidation 400 on StockReceipt (empty code + empty lines)
            var badReceiptRes = await client.PostAsJsonAsync("/api/custody/stock-receipts",
                new RecordStockReceiptRequest(
                    Code: "",
                    ReceivingCustodianId: 0,
                    ReceivedOn: new DateOnly(2026, 12, 6),
                    RecordedBy: "",
                    Lines: []));
            Assert.Equal(HttpStatusCode.BadRequest, badReceiptRes.StatusCode);
            var badReceiptBody = await badReceiptRes.Content.ReadFromJsonAsync<ApiResponse<object>>();
            Assert.NotNull(badReceiptBody?.Errors);
            Assert.Contains(badReceiptBody.Errors, e => e.Field == "Code");
            Assert.Contains(badReceiptBody.Errors, e => e.Field == "Lines");

            // 2. FluentValidation 400 on Allocation (same sender & recipient + half-specified serial range)
            var badAllocRes = await client.PostAsJsonAsync("/api/custody/allocations",
                new CreateAllocationRequest(
                    Code: "CP-BAD",
                    FromCustodianId: 5,
                    ToCustodianId: 5,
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
            Assert.Equal(HttpStatusCode.BadRequest, badAllocRes.StatusCode);
            var badAllocBody = await badAllocRes.Content.ReadFromJsonAsync<ApiResponse<object>>();
            Assert.NotNull(badAllocBody?.Errors);
            Assert.Contains(badAllocBody.Errors, e => e.Field == "ToCustodianId");
            Assert.Contains(badAllocBody.Errors, e => e.Field.Contains("SerialFrom", StringComparison.Ordinal));

            // 3. FluentValidation 400 on ConfirmAllocation (blank ConfirmedBy)
            var badConfirmRes = await client.PostAsJsonAsync("/api/custody/allocations/1/confirm",
                new ConfirmAllocationReceiptRequest(ConfirmedByCustodianId: 2, ConfirmedBy: ""));
            Assert.Equal(HttpStatusCode.BadRequest, badConfirmRes.StatusCode);

            // 4. 404 Not Found for unknown receipts and allocations
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/custody/stock-receipts/9999")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/custody/allocations/9999")).StatusCode);
            var missingConfirmRes = await client.PostAsJsonAsync("/api/custody/allocations/9999/confirm",
                new ConfirmAllocationReceiptRequest(ConfirmedByCustodianId: 2, ConfirmedBy: "user.2"));
            Assert.Equal(HttpStatusCode.NotFound, missingConfirmRes.StatusCode);

            // 5. 409 Conflict on duplicate receipt code and unowned serial allocation
            var validReceipt = new RecordStockReceiptRequest(
                Code: "PN-UNIQ-01",
                ReceivingCustodianId: 1,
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
            Assert.Equal(HttpStatusCode.Created,
                (await client.PostAsJsonAsync("/api/custody/stock-receipts", validReceipt)).StatusCode);

            var dupCodeRes = await client.PostAsJsonAsync("/api/custody/stock-receipts",
                validReceipt with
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
            Assert.Equal(HttpStatusCode.Conflict, dupCodeRes.StatusCode);

            var unownedAllocRes = await client.PostAsJsonAsync("/api/custody/allocations",
                new CreateAllocationRequest(
                    Code: "CP-UNOWNED",
                    FromCustodianId: 1,
                    ToCustodianId: 2,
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
            Assert.Equal(HttpStatusCode.Conflict, unownedAllocRes.StatusCode);

            var savedAllocations = await client.GetFromJsonAsync<ApiResponse<Allocation[]>>("/api/custody/allocations");
            Assert.Empty(savedAllocations!.Data!);
        }
        finally
        {
            DeleteDbFiles(dbPath);
        }
    }

    private static WebApplicationFactory<Program> CreateFactory(string dbPath) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            // The generated content-root path points at the build machine's source tree, which does not
            // exist inside the test container; the test output directory holds the copied appsettings.
            builder.UseContentRoot(AppContext.BaseDirectory);
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:Catalog"] = $"Data Source={dbPath}"
                });
            });
        });

    private static async Task<(long UnitId, long PrinterId, long SchemaId)> SeedCatalogReferencesAsync(
        WebApplicationFactory<Program> factory)
    {
        using var scope = factory.Services.CreateScope();
        var catalogDb = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
        var unit = new PackagingUnit { Name = "Book" };
        var printer = new Printer { Name = "API Printer", TaxCode = $"03{Guid.NewGuid():N}"[..12] };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "API-", SequenceLength = 4 };
        catalogDb.AddRange(unit, printer, schema);
        await catalogDb.SaveChangesAsync();
        return (unit.Id, printer.Id, schema.Id);
    }

    private static string NewTempDbPath() =>
        Path.Combine(Path.GetTempPath(), $"qlac-api-{Guid.NewGuid():N}.db");

    private static void DeleteDbFiles(string dbPath)
    {
        SqliteConnection.ClearAllPools();
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            var candidate = dbPath + suffix;
            if (File.Exists(candidate))
            {
                File.Delete(candidate);
            }
        }
    }
}

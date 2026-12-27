using System.Net;
using System.Text.Json;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Tests.TypedClient;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class PrintBatchApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private PostgresTestDatabase _testDb = null!;
    private HttpClient _http = null!;
    private CatalogApiClient _catalog = null!;
    private long _templateId;
    private long _unitId;
    private long _printerId;
    private long _otherPrinterId;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _http = host.UseDatabase(_testDb);
        _catalog = new CatalogApiClient(_http);
        var unit = new PackagingUnit { Name = "Batch unit" };
        var printer = new Printer { Name = "Batch printer", TaxCode = "0300111222" };
        var otherPrinter = new Printer { Name = "Other batch printer", TaxCode = "0300111333" };
        await _testDb.SeedCatalogAsync(unit, printer, otherPrinter);
        (_unitId, _printerId, _otherPrinterId) = (unit.Id, printer.Id, otherPrinter.Id);
        var template = await _catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "ZZBATCH",
            Version: 1,
            Name: "Template of the paged batches",
            PromulgationDecision: "QD-PAGE",
            ApprovedAt: new DateOnly(2026, 12, 15),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: _unitId,
            ManagementUnitId: _unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK",
            SerialSchemaId: null));
        Assert.Equal(HttpStatusCode.Created, template.Status);
        _templateId = template.Data;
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
    public async Task Batch_list_returns_the_requested_page_newest_first()
    {
        var ids = new List<long>();
        for (var day = 1; day <= 5; day++)
        {
            ids.Add(await RecordAsync(day));
        }

        var page = await GetPageAsync(new PrintBatchQuery(TemplateId: _templateId, Page: 2, PageSize: 2));

        Assert.Equal([ids[2], ids[1]], page.Items.Select(b => b.Id));
        Assert.Equal((2, 2, 5, 3, true, true),
            (page.Page, page.PageSize, page.TotalCount, page.TotalPages, page.HasPreviousPage, page.HasNextPage));
    }

    [Fact]
    public async Task Batch_list_totals_the_cost_of_every_filtered_batch_not_only_of_the_page()
    {
        await RecordAsync(day: 1, quantity: 10, unitCost: 1.5m);
        await RecordAsync(day: 2, quantity: 20, unitCost: 2);
        await RecordAsync(day: 3, quantity: 30, unitCost: 3);

        var all = await GetPageAsync(new PrintBatchQuery(TemplateId: _templateId, PageSize: 1));
        var firstTwoDays = await GetPageAsync(new PrintBatchQuery(
            TemplateId: _templateId, PrintedTo: new DateOnly(2026, 12, 2), PageSize: 1));

        Assert.Single(all.Items);
        Assert.Equal(145m, all.TotalCost);
        Assert.Equal(55m, firstTwoDays.TotalCost);
    }

    [Fact]
    public async Task Batch_list_filters_by_printer_and_by_an_inclusive_print_date_range()
    {
        var first = await RecordAsync(day: 1);
        var second = await RecordAsync(day: 2, printerId: _otherPrinterId);
        var third = await RecordAsync(day: 3);
        await RecordAsync(day: 4);

        var byPrinter = await GetPageAsync(new PrintBatchQuery(TemplateId: _templateId, PrinterId: _otherPrinterId));
        var byDate = await GetPageAsync(new PrintBatchQuery(
            TemplateId: _templateId,
            PrintedFrom: new DateOnly(2026, 12, 1),
            PrintedTo: new DateOnly(2026, 12, 3)));

        Assert.Equal([second], byPrinter.Items.Select(b => b.Id));
        Assert.Equal([third, second, first], byDate.Items.Select(b => b.Id));
    }

    [Fact]
    public async Task Batch_list_matching_nothing_is_an_empty_first_page_that_costs_nothing()
    {
        var page = await GetPageAsync(new PrintBatchQuery(TemplateId: _templateId));

        Assert.Empty(page.Items);
        Assert.Equal((1, 0, 0, 0m), (page.Page, page.TotalCount, page.TotalPages, page.TotalCost));
    }

    [Fact]
    public async Task Batch_list_defaults_to_the_first_page_and_clamps_the_page_size()
    {
        var all = (await _catalog.ListAllPrintBatchesAsync()).Data;

        var byDefault = await GetPageAsync(new PrintBatchQuery());
        var clamped = await GetPageAsync(new PrintBatchQuery(Page: 0, PageSize: 5000));

        Assert.Equal((1, 20), (byDefault.Page, byDefault.PageSize));
        Assert.Equal((1, 100), (clamped.Page, clamped.PageSize));
        Assert.Equal(all.Length, byDefault.TotalCount);
        Assert.Equal(all.Select(b => b.Id).Reverse().Take(100), clamped.Items.Select(b => b.Id));
    }

    [Fact]
    public async Task Batch_list_serializes_the_page_and_its_total_cost_in_camel_case()
    {
        var response = await _http.GetAsync(CatalogApiClient.BatchesUrl);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var data = json.RootElement.GetProperty("data");
        Assert.Equal(JsonValueKind.Array, data.GetProperty("items").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("page").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("pageSize").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("totalCount").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("totalPages").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("totalCost").ValueKind);
        Assert.False(data.GetProperty("hasPreviousPage").GetBoolean());
        Assert.Equal(data.GetProperty("totalPages").GetInt32() > 1, data.GetProperty("hasNextPage").GetBoolean());
    }

    [Theory]
    [InlineData("?page=1.5")]
    [InlineData("?templateId=abc")]
    [InlineData("?printedFrom=yesterday")]
    public async Task Batch_list_reports_unreadable_query_values_as_client_errors(string queryString)
    {
        var response = await _http.GetAsync(CatalogApiClient.BatchesUrl + queryString);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private async Task<PrintBatchPage> GetPageAsync(PrintBatchQuery query) =>
        (await _catalog.GetPrintBatchesPageAsync(query)).Data;

    private async Task<long> RecordAsync(int day, long? printerId = null, int quantity = 10, decimal unitCost = 1)
    {
        var result = await _catalog.RecordPrintBatchAsync(new WritePrintBatchRequest(
            PrinterId: printerId ?? _printerId,
            PrintedOn: new DateOnly(2026, 12, day),
            Quantity: quantity,
            QuantityUnitId: _unitId,
            UnitCost: unitCost,
            Currency: "VND",
            TemplateId: _templateId));
        Assert.Equal(HttpStatusCode.Created, result.Status);
        return result.Data;
    }
}

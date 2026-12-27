using System.Net;
using System.Text.Json;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Tests.TypedClient;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class CertificateTemplateApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private PostgresTestDatabase _testDb = null!;
    private HttpClient _http = null!;
    private CatalogApiClient _catalog = null!;
    private long _unitId;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _http = host.UseDatabase(_testDb);
        _catalog = new CatalogApiClient(_http);
        var unit = new PackagingUnit { Name = "Template unit" };
        await _testDb.SeedCatalogAsync(unit);
        _unitId = unit.Id;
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
    public async Task Template_list_returns_the_requested_page_of_the_filtered_and_sorted_rows()
    {
        await CreateTemplatesAsync("ZZPAGE-A", "ZZPAGE-B", "ZZPAGE-C", "ZZPAGE-D", "ZZPAGE-E");

        var page = await GetPageAsync(new CertificateTemplateQuery(Search: "zzpage", Sort: "code", PageSize: 2, Page: 2));

        Assert.Equal(["ZZPAGE-C", "ZZPAGE-D"], page.Items.Select(t => t.Code));
        Assert.Equal((2, 2, 5, 3, true, true),
            (page.Page, page.PageSize, page.TotalCount, page.TotalPages, page.HasPreviousPage, page.HasNextPage));
    }

    [Fact]
    public async Task Template_list_sorts_descending_on_request()
    {
        await CreateTemplatesAsync("ZZPAGE-A", "ZZPAGE-B", "ZZPAGE-C");

        var page = await GetPageAsync(new CertificateTemplateQuery(Search: "zzpage", Sort: "code", Desc: true, PageSize: 2));

        Assert.Equal(["ZZPAGE-C", "ZZPAGE-B"], page.Items.Select(t => t.Code));
        Assert.False(page.HasPreviousPage);
        Assert.True(page.HasNextPage);
    }

    [Fact]
    public async Task Template_list_filters_by_status()
    {
        var ids = await CreateTemplatesAsync("ZZPAGE-A", "ZZPAGE-B");
        Assert.Equal(HttpStatusCode.NoContent, await _catalog.RetireTemplateAsync(ids[0]));

        var retired = await GetPageAsync(new CertificateTemplateQuery(Search: "zzpage", Status: "RETIRED"));
        var active = await GetPageAsync(new CertificateTemplateQuery(Search: "zzpage", Status: "ACTIVE"));

        Assert.Equal(["ZZPAGE-A"], retired.Items.Select(t => t.Code));
        Assert.Equal(["ZZPAGE-B"], active.Items.Select(t => t.Code));
    }

    [Fact]
    public async Task Template_list_matching_nothing_is_an_empty_first_page()
    {
        var page = await GetPageAsync(new CertificateTemplateQuery(Search: "no-such-template"));

        Assert.Empty(page.Items);
        Assert.Equal((1, 0, 0, false, false), (page.Page, page.TotalCount, page.TotalPages, page.HasPreviousPage, page.HasNextPage));
    }

    [Fact]
    public async Task Template_list_defaults_to_the_first_page_and_clamps_the_page_size()
    {
        await CreateTemplatesAsync("ZZPAGE-A");
        var all = (await _catalog.ListAllTemplatesAsync()).Data;

        var byDefault = await GetPageAsync(new CertificateTemplateQuery());
        var clamped = await GetPageAsync(new CertificateTemplateQuery(Page: 0, PageSize: 5000));

        Assert.Equal((1, 20), (byDefault.Page, byDefault.PageSize));
        Assert.Equal((1, 100), (clamped.Page, clamped.PageSize));
        Assert.Equal(all.Length, byDefault.TotalCount);
        Assert.Equal(all.Length, clamped.TotalCount);
        Assert.Equal(all.Select(t => t.Id), clamped.Items.Select(t => t.Id));
    }

    [Fact]
    public async Task Template_list_serializes_the_page_in_camel_case()
    {
        var response = await _http.GetAsync(CatalogApiClient.TemplatesUrl);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var data = json.RootElement.GetProperty("data");
        Assert.Equal(JsonValueKind.Array, data.GetProperty("items").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("page").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("pageSize").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("totalCount").ValueKind);
        Assert.Equal(JsonValueKind.Number, data.GetProperty("totalPages").ValueKind);
        Assert.False(data.GetProperty("hasPreviousPage").GetBoolean());
        Assert.Equal(data.GetProperty("totalPages").GetInt32() > 1, data.GetProperty("hasNextPage").GetBoolean());
    }

    [Theory]
    [InlineData("?pageSize=abc")]
    [InlineData("?page=1.5")]
    [InlineData("?desc=maybe")]
    public async Task Template_list_reports_unreadable_query_values_as_client_errors(string queryString)
    {
        var response = await _http.GetAsync(CatalogApiClient.TemplatesUrl + queryString);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(400, json.RootElement.GetProperty("status").GetInt32());
    }

    [Fact]
    public async Task Template_list_rejects_an_unknown_sort_key()
    {
        var result = await _catalog.GetTemplatesPageAsync(new CertificateTemplateQuery(Sort: "bogus"));

        Assert.Equal(HttpStatusCode.BadRequest, result.Status);
        Assert.Equal("Validation failed.", result.Message);
        Assert.Contains(result.Errors!, e => e.Message.Contains("id, code, name, status"));
    }

    private async Task<PagedList<PublicationTemplate>> GetPageAsync(CertificateTemplateQuery query) =>
        (await _catalog.GetTemplatesPageAsync(query)).Data;

    private async Task<long[]> CreateTemplatesAsync(params string[] codes)
    {
        var ids = new List<long>();
        foreach (var code in codes)
        {
            var result = await _catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
                Code: code,
                Version: 1,
                Name: $"Paged template {code}",
                PromulgationDecision: "QD-PAGE",
                ApprovedAt: new DateOnly(2026, 12, 15),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: _unitId,
                ManagementUnitId: _unitId,
                TrackingMode: "QUANTITY",
                PlyCount: 1,
                ContentMode: "BLANK",
                SerialSchemaId: null));
            Assert.Equal(HttpStatusCode.Created, result.Status);
            ids.Add(result.Data);
        }
        return [.. ids];
    }
}

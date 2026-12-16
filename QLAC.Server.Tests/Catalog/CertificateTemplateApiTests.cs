using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class CertificateTemplateApiTests : IAsyncLifetime
{
    private const string ListUrl = "/api/catalog/certificate-templates";

    private PostgresTestDatabase _testDb = null!;
    private WebApplicationFactory<Program> _factory = null!;
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateAsync();
        _factory = ApiTestFactory.Create(_testDb.ConnectionString);
        _client = _factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        _client?.Dispose();
        if (_factory is not null) await _factory.DisposeAsync();
        if (_testDb is not null) await _testDb.DisposeAsync();
    }

    [Fact]
    public async Task Template_list_returns_the_requested_page_of_the_filtered_and_sorted_rows()
    {
        await CreateTemplatesAsync("ZZPAGE-A", "ZZPAGE-B", "ZZPAGE-C", "ZZPAGE-D", "ZZPAGE-E");

        var page = await GetPageAsync("?search=zzpage&sort=code&pageSize=2&page=2");

        Assert.Equal(["ZZPAGE-C", "ZZPAGE-D"], page.Items.Select(t => t.Code));
        Assert.Equal((2, 2, 5, 3, true, true),
            (page.Page, page.PageSize, page.TotalCount, page.TotalPages, page.HasPreviousPage, page.HasNextPage));
    }

    [Fact]
    public async Task Template_list_sorts_descending_on_request()
    {
        await CreateTemplatesAsync("ZZPAGE-A", "ZZPAGE-B", "ZZPAGE-C");

        var page = await GetPageAsync("?search=zzpage&sort=code&desc=true&pageSize=2");

        Assert.Equal(["ZZPAGE-C", "ZZPAGE-B"], page.Items.Select(t => t.Code));
        Assert.False(page.HasPreviousPage);
        Assert.True(page.HasNextPage);
    }

    [Fact]
    public async Task Template_list_filters_by_status()
    {
        var ids = await CreateTemplatesAsync("ZZPAGE-A", "ZZPAGE-B");
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{ListUrl}/{ids[0]}")).StatusCode);

        var retired = await GetPageAsync("?search=zzpage&status=RETIRED");
        var active = await GetPageAsync("?search=zzpage&status=ACTIVE");

        Assert.Equal(["ZZPAGE-A"], retired.Items.Select(t => t.Code));
        Assert.Equal(["ZZPAGE-B"], active.Items.Select(t => t.Code));
    }

    [Fact]
    public async Task Template_list_matching_nothing_is_an_empty_first_page()
    {
        var page = await GetPageAsync("?search=no-such-template");

        Assert.Empty(page.Items);
        Assert.Equal((1, 0, 0, false, false), (page.Page, page.TotalCount, page.TotalPages, page.HasPreviousPage, page.HasNextPage));
    }

    [Fact]
    public async Task Template_list_defaults_to_the_first_page_and_clamps_the_page_size()
    {
        await CreateTemplatesAsync("ZZPAGE-A");
        var all = (await _client.GetFromJsonAsync<ApiResponse<PublicationTemplate[]>>(ListUrl + "/all"))!.Data!;

        var byDefault = await GetPageAsync("");
        var clamped = await GetPageAsync("?page=0&pageSize=5000");

        Assert.Equal((1, 20), (byDefault.Page, byDefault.PageSize));
        Assert.Equal((1, 100), (clamped.Page, clamped.PageSize));
        Assert.Equal(all.Length, byDefault.TotalCount);
        Assert.Equal(all.Length, clamped.TotalCount);
        Assert.Equal(all.Select(t => t.Id), clamped.Items.Select(t => t.Id));
    }

    [Fact]
    public async Task Template_list_serializes_the_page_in_camel_case()
    {
        var response = await _client.GetAsync(ListUrl);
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
        var response = await _client.GetAsync(ListUrl + queryString);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(400, json.RootElement.GetProperty("status").GetInt32());
    }

    [Fact]
    public async Task Template_list_rejects_an_unknown_sort_key()
    {
        var response = await _client.GetAsync(ListUrl + "?sort=bogus");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<ApiResponse<object>>();
        Assert.Equal("Validation failed.", body!.Message);
        Assert.Contains(body.Errors!, e => e.Message.Contains("id, code, name, status"));
    }

    private async Task<PagedList<PublicationTemplate>> GetPageAsync(string queryString) =>
        (await _client.GetFromJsonAsync<ApiResponse<PagedList<PublicationTemplate>>>(ListUrl + queryString))!.Data!;

    private async Task<long[]> CreateTemplatesAsync(params string[] codes)
    {
        var ids = new List<long>();
        foreach (var code in codes)
        {
            var response = await _client.PostAsJsonAsync(ListUrl, new CreateCertificateTemplateRequest(
                Code: code,
                Version: 1,
                Name: $"Paged template {code}",
                PromulgationDecision: "QD-PAGE",
                ApprovedAt: new DateOnly(2026, 12, 15),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: 1,
                ManagementUnitId: 1,
                TrackingMode: "QUANTITY",
                PlyCount: 1,
                ContentMode: "BLANK",
                SerialSchemaId: null));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            ids.Add((await response.Content.ReadFromJsonAsync<ApiResponse<long>>())!.Data);
        }
        return [.. ids];
    }
}

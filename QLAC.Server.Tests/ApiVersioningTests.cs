using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace QLAC.Server.Tests;

public class ApiVersioningTests : IAsyncLifetime
{
    private PostgresTestDatabase _testDb = null!;
    private WebApplicationFactory<Program> _factory = null!;
    private HttpClient _http = null!;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateAsync();
        _factory = ApiTestFactory.Create(_testDb.ConnectionString);
        _http = _factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        _http?.Dispose();
        if (_factory is not null) await _factory.DisposeAsync();
        if (_testDb is not null) await _testDb.DisposeAsync();
    }

    [Theory]
    [InlineData("/api/v1/catalog/certificate-templates")]
    [InlineData("/api/v1/catalog/print-batches")]
    [InlineData("/api/v1/custody/stock-receipts")]
    [InlineData("/api/v1/custody/allocations")]
    [InlineData("/api/v1/weatherforecast")]
    public async Task V1_endpoints_respond_and_report_supported_versions(string path)
    {
        using var response = await _http.GetAsync(path);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.TryGetValues("api-supported-versions", out var versions));
        Assert.Contains("1", versions);
    }

    [Theory]
    [InlineData("/api/catalog/certificate-templates")]
    [InlineData("/api/custody/stock-receipts")]
    [InlineData("/api/weatherforecast")]
    public async Task Unversioned_api_routes_are_not_found(string path)
    {
        using var response = await _http.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Unsupported_api_version_is_rejected()
    {
        using var response = await _http.GetAsync("/api/v2/catalog/certificate-templates");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}

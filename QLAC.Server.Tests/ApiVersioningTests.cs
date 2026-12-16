using System.Net;
using Xunit;

namespace QLAC.Server.Tests;

public class ApiVersioningTests(ApiVersioningTests.Fixture fixture) : IClassFixture<ApiVersioningTests.Fixture>
{
    public sealed class Fixture : IAsyncLifetime
    {
        private readonly ApiTestHost _host = new();
        private PostgresTestDatabase _testDb = null!;

        public HttpClient Http { get; private set; } = null!;

        public async Task InitializeAsync()
        {
            await _host.InitializeAsync();
            _testDb = await PostgresTestDatabase.CreateSeededAsync();
            Http = _host.UseDatabase(_testDb);
        }

        public async Task DisposeAsync()
        {
            Http?.Dispose();
            await _host.DisposeAsync();
            if (_testDb is not null)
            {
                await _testDb.DisposeAsync();
            }
        }
    }

    [Theory]
    [InlineData("/api/v1/catalog/certificate-templates")]
    [InlineData("/api/v1/catalog/print-batches")]
    [InlineData("/api/v1/custody/stock-receipts")]
    [InlineData("/api/v1/custody/allocations")]
    [InlineData("/api/v1/weatherforecast")]
    public async Task V1_endpoints_respond_and_report_supported_versions(string path)
    {
        using var response = await fixture.Http.GetAsync(path);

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
        using var response = await fixture.Http.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Unsupported_api_version_is_rejected()
    {
        using var response = await fixture.Http.GetAsync("/api/v2/catalog/certificate-templates");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}

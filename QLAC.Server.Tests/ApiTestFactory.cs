using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace QLAC.Server.Tests;

/// <summary>
/// The host under test, in Development mode (startup seeding included), pointed at one test database.
/// </summary>
internal static class ApiTestFactory
{
    public static WebApplicationFactory<Program> Create(string connectionString) =>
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
                    ["ConnectionStrings:Catalog"] = connectionString
                });
            });
        });
}

using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using QLAC.Server.BuildingBlocks.Storage;

namespace QLAC.Server.Tests;

/// <summary>
/// The host under test, in Development mode (startup seeding included), pointed at one test database.
/// </summary>
internal static class ApiTestFactory
{
    public static WebApplicationFactory<Program> Create(string connectionString, StorageOptions? storage = null) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            // The generated content-root path points at the build machine's source tree, which does not
            // exist inside the test container; the test output directory holds the copied appsettings.
            builder.UseContentRoot(AppContext.BaseDirectory);
            builder.ConfigureAppConfiguration((_, config) =>
            {
                var settings = new Dictionary<string, string?>
                {
                    ["ConnectionStrings:Catalog"] = connectionString
                };

                if (storage is not null)
                {
                    settings["Storage:ServiceUrl"] = storage.ServiceUrl;
                    settings["Storage:AccessKey"] = storage.AccessKey;
                    settings["Storage:SecretKey"] = storage.SecretKey;
                    settings["Storage:BucketName"] = storage.BucketName;
                    settings["Storage:Region"] = storage.Region;
                    settings["Storage:ForcePathStyle"] = storage.ForcePathStyle.ToString();
                }

                config.AddInMemoryCollection(settings);
            });
        });
}

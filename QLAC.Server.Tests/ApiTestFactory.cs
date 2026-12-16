using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using QLAC.Server.BuildingBlocks.Storage;
using Xunit;

namespace QLAC.Server.Tests;

/// <summary>
/// Per-class ASP.NET Core host under test in Development mode. Reuses a single <see cref="WebApplicationFactory{TEntryPoint}"/>
/// (and compiled Wolverine handlers) per test class while switching each test onto its own isolated database and bucket.
/// </summary>
public sealed class ApiTestHost : IAsyncLifetime
{
    private readonly SwitchableConfigurationProvider _configProvider = new();
    private IObjectStorage? _currentStorage;
    private WebApplicationFactory<Program>? _factory;

    public IServiceProvider Services => EnsureFactory().Services;

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        if (_factory is not null)
        {
            await _factory.DisposeAsync();
        }
    }

    internal HttpClient UseDatabase(PostgresTestDatabase database, IObjectStorage? storage = null)
    {
        _configProvider.SetConnectionString(database.ConnectionString);
        _currentStorage = storage;
        return EnsureFactory().CreateClient();
    }

    private WebApplicationFactory<Program> EnsureFactory()
    {
        if (_factory is not null)
        {
            return _factory;
        }

        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            // The generated content-root path points at the build machine's source tree, which does not
            // exist inside the test container; the test output directory holds the copied appsettings.
            builder.UseContentRoot(AppContext.BaseDirectory);
            builder.ConfigureLogging(logging => logging.SetMinimumLevel(LogLevel.Warning));
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.Add(new SwitchableConfigurationSource(_configProvider));
            });
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IObjectStorage>();
                services.AddSingleton<IObjectStorage>(sp =>
                {
                    var fallback = new S3ObjectStorage(sp.GetRequiredService<IOptions<StorageOptions>>());
                    return new SwitchableObjectStorage(() => _currentStorage, fallback);
                });
            });
        });

        return _factory;
    }

    private sealed class SwitchableConfigurationSource(SwitchableConfigurationProvider provider) : IConfigurationSource
    {
        public IConfigurationProvider Build(IConfigurationBuilder builder) => provider;
    }

    private sealed class SwitchableConfigurationProvider : ConfigurationProvider
    {
        public void SetConnectionString(string connectionString) =>
            Set("ConnectionStrings:Catalog", connectionString);
    }
}

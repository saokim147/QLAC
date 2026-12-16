using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using QLAC.Server.BuildingBlocks.Storage;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;
using Wolverine.FluentValidation;

namespace QLAC.Server.Tests;

/// <summary>
/// A migrated, isolated database and headless Wolverine host for CQRS command and query tests.
/// </summary>
internal sealed class ModuleTestDatabase : IAsyncDisposable
{
    private readonly PostgresTestDatabase _database;
    private readonly IHost _host;
    private readonly DbContextOptions<CatalogDbContext> _catalogOptions;
    private readonly DbContextOptions<CustodyDbContext> _custodyOptions;

    private ModuleTestDatabase(PostgresTestDatabase database, IHost host)
    {
        _database = database;
        _host = host;
        _catalogOptions = new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(database.ConnectionString).Options;
        _custodyOptions = new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql(database.ConnectionString).Options;
    }

    public static async Task<ModuleTestDatabase> CreateAsync(StorageOptions? storage = null)
    {
        var database = await PostgresTestDatabase.CreateAsync();

        var builder = Host.CreateApplicationBuilder();
        builder.UseWolverine(options =>
        {
            options.ApplicationAssembly = typeof(Program).Assembly;
            options.UseFluentValidation();
            options.CodeGeneration.AlwaysUseServiceLocationFor<CatalogDbContext>();
            options.CodeGeneration.AlwaysUseServiceLocationFor<CustodyDbContext>();
        });
        builder.Services.AddDbContext<CatalogDbContext>(options => options.UseNpgsql(database.ConnectionString));
        builder.Services.AddDbContext<CustodyDbContext>(options => options.UseNpgsql(database.ConnectionString));
        if (storage is not null)
        {
            builder.Services.Configure<StorageOptions>(options =>
            {
                options.ServiceUrl = storage.ServiceUrl;
                options.AccessKey = storage.AccessKey;
                options.SecretKey = storage.SecretKey;
                options.BucketName = storage.BucketName;
                options.Region = storage.Region;
                options.ForcePathStyle = storage.ForcePathStyle;
            });
            builder.Services.AddSingleton<IObjectStorage, S3ObjectStorage>();
        }

        var host = builder.Build();
        await host.StartAsync();

        var instance = new ModuleTestDatabase(database, host);
        await using (var catalog = instance.CreateCatalogContext())
        {
            await catalog.Database.MigrateAsync();
        }

        await using (var custody = instance.CreateCustodyContext())
        {
            await custody.Database.MigrateAsync();
        }

        return instance;
    }

    /// <summary>Seeds reference rows (units, printers, serial schemas) that commands do not create.</summary>
    public async Task SeedCatalogAsync(params object[] entities)
    {
        await using var db = CreateCatalogContext();
        db.AddRange(entities);
        await db.SaveChangesAsync();
    }

    public CatalogDbContext CreateCatalogContext() => new(_catalogOptions);

    public CustodyDbContext CreateCustodyContext() => new(_custodyOptions);

    /// <summary>Creates a fresh DI scope so nothing tracked carries over between phases.</summary>
    public ModuleTestScope CreateScope() => new(_host.Services.CreateAsyncScope());

    public async ValueTask DisposeAsync()
    {
        await _host.StopAsync();
        _host.Dispose();
        await _database.DisposeAsync();
    }
}

internal sealed class ModuleTestScope(AsyncServiceScope scope) : IAsyncDisposable
{
    public IMessageBus Bus => scope.ServiceProvider.GetRequiredService<IMessageBus>();

    public Task<T> InvokeAsync<T>(object message, CancellationToken ct = default) =>
        Bus.InvokeAsync<T>(message, ct);

    public ValueTask DisposeAsync() => scope.DisposeAsync();
}

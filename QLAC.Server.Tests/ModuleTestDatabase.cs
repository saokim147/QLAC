using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.BuildingBlocks.Storage;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;
using Wolverine.FluentValidation;
using Xunit;

namespace QLAC.Server.Tests;

/// <summary>
/// Per-class headless Wolverine host so handler discovery and runtime codegen happen once per test class
/// while each test still executes against its own isolated PostgreSQL database.
/// </summary>
public sealed class ModuleTestHost : IAsyncLifetime
{
    private IHost _host = null!;
    private string _connectionString = string.Empty;
    private IObjectStorage? _currentStorage;

    public async Task InitializeAsync()
    {
        var builder = Host.CreateApplicationBuilder();
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.UseWolverine(options =>
        {
            options.ApplicationAssembly = typeof(Program).Assembly;
            options.UseFluentValidation();
            options.Policies.AddMiddleware<ActorPropagationWolverineMiddleware>();
            options.CodeGeneration.AlwaysUseServiceLocationFor<CatalogDbContext>();
            options.CodeGeneration.AlwaysUseServiceLocationFor<CustodyDbContext>();
        });
        builder.Services.AddScoped<ICurrentActorAccessor, ScopedCurrentActorAccessor>();
        builder.Services.AddDbContext<CatalogDbContext>((_, options) => options.UseNpgsql(_connectionString));
        builder.Services.AddDbContext<CustodyDbContext>((_, options) => options.UseNpgsql(_connectionString));
        builder.Services.AddSingleton<IObjectStorage>(new SwitchableObjectStorage(() => _currentStorage));

        _host = builder.Build();
        await _host.StartAsync();
    }

    public async Task DisposeAsync()
    {
        if (_host is not null)
        {
            await _host.StopAsync();
            _host.Dispose();
        }
    }

    internal async Task<ModuleTestDatabase> CreateDatabaseAsync(IObjectStorage? storage = null)
    {
        var database = await PostgresTestDatabase.CreateAsync();
        _connectionString = database.ConnectionString;
        _currentStorage = storage;
        return new ModuleTestDatabase(database, _host);
    }
}

/// <summary>
/// A migrated, isolated database paired with the class-level headless Wolverine host for CQRS command and query tests.
/// </summary>
internal sealed class ModuleTestDatabase : IAsyncDisposable
{
    private readonly PostgresTestDatabase _database;
    private readonly IHost _host;
    private readonly DbContextOptions<CatalogDbContext> _catalogOptions;
    private readonly DbContextOptions<CustodyDbContext> _custodyOptions;

    internal ModuleTestDatabase(PostgresTestDatabase database, IHost host)
    {
        _database = database;
        _host = host;
        _catalogOptions = new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(database.ConnectionString).Options;
        _custodyOptions = new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql(database.ConnectionString).Options;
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
    public ModuleTestScope CreateScope(ActorContext? actor = null)
    {
        var scope = _host.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>().Current = actor ?? ActorContext.System;
        return new ModuleTestScope(scope);
    }

    public ValueTask DisposeAsync() => _database.DisposeAsync();
}

internal sealed class ModuleTestScope(AsyncServiceScope scope) : IAsyncDisposable
{
    public IMessageBus Bus => scope.ServiceProvider.GetRequiredService<IMessageBus>();

    public Task<T> InvokeAsync<T>(object message, CancellationToken ct = default) =>
        Bus.InvokeAsync<T>(message, ct);

    public ValueTask DisposeAsync() => scope.DisposeAsync();
}

using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Repository;

namespace QLAC.Server.Tests;

/// <summary>
/// A migrated, isolated database for repository-level tests. Tests depend on
/// <see cref="ICatalogRepository"/>/<see cref="ICustodyRepository"/> only; the concrete contexts
/// and repositories are wired here.
/// </summary>
internal sealed class RepositoryTestDatabase : IAsyncDisposable
{
    private readonly PostgresTestDatabase _database;
    private readonly DbContextOptions<CatalogDbContext> _catalogOptions;
    private readonly DbContextOptions<CustodyDbContext> _custodyOptions;

    private RepositoryTestDatabase(PostgresTestDatabase database)
    {
        _database = database;
        _catalogOptions = new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(database.ConnectionString).Options;
        _custodyOptions = new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql(database.ConnectionString).Options;
    }

    public static async Task<RepositoryTestDatabase> CreateAsync()
    {
        var database = new RepositoryTestDatabase(await PostgresTestDatabase.CreateAsync());
        await using (var catalog = new CatalogDbContext(database._catalogOptions))
            await catalog.Database.MigrateAsync();
        await using (var custody = new CustodyDbContext(database._custodyOptions))
            await custody.Database.MigrateAsync();
        return database;
    }

    /// <summary>Seeds reference rows (units, printers, serial schemas) the repositories do not create.</summary>
    public async Task SeedCatalogAsync(params object[] entities)
    {
        await using var db = new CatalogDbContext(_catalogOptions);
        db.AddRange(entities);
        await db.SaveChangesAsync();
    }

    public CatalogDbContext CreateCatalogContext() => new(_catalogOptions);

    /// <summary>A fresh unit of work: its own contexts, so nothing tracked carries over between phases.</summary>
    public RepositoryUnitOfWork CreateUnitOfWork() =>
        new(new CatalogDbContext(_catalogOptions), new CustodyDbContext(_custodyOptions));

    public async ValueTask DisposeAsync() => await _database.DisposeAsync();
}

internal sealed class RepositoryUnitOfWork(CatalogDbContext catalogDb, CustodyDbContext custodyDb) : IAsyncDisposable
{
    public ICatalogRepository Catalog { get; } = new CatalogRepository(catalogDb);

    public ICustodyRepository Custody { get; } = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));

    public int TrackedCustodyEntries => custodyDb.ChangeTracker.Entries().Count();

    public async ValueTask DisposeAsync()
    {
        await custodyDb.DisposeAsync();
        await catalogDb.DisposeAsync();
    }
}

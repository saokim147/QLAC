using Microsoft.EntityFrameworkCore;
using Npgsql;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Identity.Data;
using Testcontainers.PostgreSql;

namespace QLAC.Server.Tests;

internal sealed class PostgresTestDatabase : IAsyncDisposable
{
    private const string MigratedTemplateName = "qlac_template";
    private const string SeededTemplateName = "qlac_template_seeded";

    private static readonly Lazy<Task<PostgreSqlContainer>> SharedContainer = new(StartContainerAsync);
    private static readonly Lazy<Task<string>> MigratedTemplate = new(InitializeMigratedTemplateAsync);
    private static readonly Lazy<Task<string>> SeededTemplate = new(InitializeSeededTemplateAsync);
    private static readonly SemaphoreSlim CreateDatabaseLock = new(1, 1);

    private readonly string _adminConnectionString;
    private readonly string _databaseName;

    private PostgresTestDatabase(string adminConnectionString, string databaseName, string connectionString)
    {
        _adminConnectionString = adminConnectionString;
        _databaseName = databaseName;
        ConnectionString = connectionString;
    }

    public string ConnectionString { get; }

    public CatalogDbContext CreateCatalogContext() =>
        new(new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(ConnectionString).Options);

    public CustodyDbContext CreateCustodyContext() =>
        new(new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql(ConnectionString).Options);

    public IdentityDbContext CreateIdentityContext() =>
        new(new DbContextOptionsBuilder<IdentityDbContext>().UseNpgsql(ConnectionString).Options);

    public async Task SeedCatalogAsync(params object[] entities)
    {
        await using var db = CreateCatalogContext();
        db.AddRange(entities);
        await db.SaveChangesAsync();
    }

    public async Task<long> AddPrintBatchAsync(
        long templateId, int quantity, string? serialFrom = null, string? serialTo = null)
    {
        await using var db = CreateCatalogContext();
        var unitId = await db.PublicationTemplates.Where(t => t.Id == templateId).Select(t => t.ManagementUnitId).SingleAsync();
        var printer = await db.Printers.FirstOrDefaultAsync();
        if (printer is null)
        {
            printer = new Printer { Name = "Batch printer", TaxCode = "0300000000" };
            db.Add(printer);
            await db.SaveChangesAsync();
        }

        var batch = new PrintBatch
        {
            TemplateId = templateId,
            PrinterId = printer.Id,
            PrintedOn = new DateOnly(2026, 12, 1),
            Quantity = quantity,
            QuantityUnitId = unitId,
            UnitCost = 1000m,
            Currency = "VND",
            SerialFrom = serialFrom,
            SerialTo = serialTo,
            Status = "COMPLETED"
        };
        db.Add(batch);
        await db.SaveChangesAsync();
        return batch.Id;
    }

    public static async Task<PostgresTestDatabase> CreateAsync()
    {
        var adminConnectionString = await MigratedTemplate.Value;
        return await CloneTemplateAsync(adminConnectionString, MigratedTemplateName);
    }

    public static async Task<PostgresTestDatabase> CreateSeededAsync()
    {
        var adminConnectionString = await SeededTemplate.Value;
        return await CloneTemplateAsync(adminConnectionString, SeededTemplateName);
    }

    public async ValueTask DisposeAsync()
    {
        await using (var dbConn = new NpgsqlConnection(ConnectionString))
        {
            NpgsqlConnection.ClearPool(dbConn);
        }

        await using var conn = new NpgsqlConnection(_adminConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{_databaseName}\" WITH (FORCE);", conn);
        await cmd.ExecuteNonQueryAsync();
    }

    private static async Task<PostgresTestDatabase> CloneTemplateAsync(string adminConnectionString, string templateName)
    {
        var databaseName = $"qlac_test_{Guid.NewGuid():N}";

        await CreateDatabaseLock.WaitAsync();
        try
        {
            await using var conn = new NpgsqlConnection(adminConnectionString);
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(
                $"CREATE DATABASE \"{databaseName}\" TEMPLATE \"{templateName}\";",
                conn);
            await cmd.ExecuteNonQueryAsync();
        }
        finally
        {
            CreateDatabaseLock.Release();
        }

        var builder = new NpgsqlConnectionStringBuilder(adminConnectionString)
        {
            Database = databaseName,
            MaxPoolSize = 20,
            ConnectionIdleLifetime = 5,
            ConnectionPruningInterval = 2
        };

        return new PostgresTestDatabase(adminConnectionString, databaseName, builder.ConnectionString);
    }

    private static async Task<PostgreSqlContainer> StartContainerAsync()
    {
        var container = new PostgreSqlBuilder("postgres:17-alpine")
            .WithCommand(
                "-c", "fsync=off",
                "-c", "synchronous_commit=off",
                "-c", "full_page_writes=off",
                "-c", "max_connections=300")
            .Build();
        await container.StartAsync();
        return container;
    }

    private static async Task<string> InitializeMigratedTemplateAsync()
    {
        var container = await SharedContainer.Value;
        var adminConnectionString = container.GetConnectionString();

        await using (var conn = new NpgsqlConnection(adminConnectionString))
        {
            await conn.OpenAsync();
            await using var createCmd = new NpgsqlCommand($"CREATE DATABASE \"{MigratedTemplateName}\";", conn);
            await createCmd.ExecuteNonQueryAsync();
        }

        var templateConnectionString = new NpgsqlConnectionStringBuilder(adminConnectionString)
        {
            Database = MigratedTemplateName,
            Pooling = false
        }.ConnectionString;

        await using (var dataSource = NpgsqlDataSource.Create(templateConnectionString))
        {
            var catalogOptions = new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(dataSource).Options;
            await using (var catalog = new CatalogDbContext(catalogOptions))
            {
                await catalog.Database.MigrateAsync();
            }

            var custodyOptions = new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql(dataSource).Options;
            await using (var custody = new CustodyDbContext(custodyOptions))
            {
                await custody.Database.MigrateAsync();
            }

            var identityOptions = new DbContextOptionsBuilder<IdentityDbContext>().UseNpgsql(dataSource).Options;
            await using (var identity = new IdentityDbContext(identityOptions))
            {
                await identity.Database.MigrateAsync();
            }
        }

        await FreezeTemplateDatabaseAsync(adminConnectionString, MigratedTemplateName);
        return adminConnectionString;
    }

    private static async Task<string> InitializeSeededTemplateAsync()
    {
        var adminConnectionString = await MigratedTemplate.Value;

        await CreateDatabaseLock.WaitAsync();
        try
        {
            await using var conn = new NpgsqlConnection(adminConnectionString);
            await conn.OpenAsync();
            await using var createCmd = new NpgsqlCommand(
                $"CREATE DATABASE \"{SeededTemplateName}\" TEMPLATE \"{MigratedTemplateName}\";",
                conn);
            await createCmd.ExecuteNonQueryAsync();
        }
        finally
        {
            CreateDatabaseLock.Release();
        }

        var seededConnectionString = new NpgsqlConnectionStringBuilder(adminConnectionString)
        {
            Database = SeededTemplateName,
            Pooling = false
        }.ConnectionString;

        await using (var dataSource = NpgsqlDataSource.Create(seededConnectionString))
        {
            var catalogOptions = new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(dataSource).Options;
            await using var catalog = new CatalogDbContext(catalogOptions);
            await CatalogSeeder.SeedAsync(catalog);
        }

        await FreezeTemplateDatabaseAsync(adminConnectionString, SeededTemplateName);
        return adminConnectionString;
    }

    private static async Task FreezeTemplateDatabaseAsync(string adminConnectionString, string templateName)
    {
        await using var conn = new NpgsqlConnection(adminConnectionString);
        await conn.OpenAsync();
        await using var freezeCmd = new NpgsqlCommand(
            $"ALTER DATABASE \"{templateName}\" WITH IS_TEMPLATE true ALLOW_CONNECTIONS false;",
            conn);
        await freezeCmd.ExecuteNonQueryAsync();
    }
}

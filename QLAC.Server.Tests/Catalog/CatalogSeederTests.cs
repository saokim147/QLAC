using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class CatalogSeederTests : IAsyncLifetime
{
    private RepositoryTestDatabase _database = null!;

    public async Task InitializeAsync() => await (_database = await RepositoryTestDatabase.CreateAsync()).SeedCatalogAsync();

    public async Task DisposeAsync() => await _database.DisposeAsync();

    [Fact]
    public async Task Seeding_populates_catalog_and_is_idempotent()
    {
        await using (var db = _database.CreateCatalogContext())
            await CatalogSeeder.SeedAsync(db);
        await using (var db = _database.CreateCatalogContext())
            await CatalogSeeder.SeedAsync(db);

        await using var reader = _database.CreateCatalogContext();
        Assert.Equal(6, await reader.PackagingUnits.CountAsync());
        Assert.NotEmpty(await reader.Printers.ToListAsync());
        Assert.NotEmpty(await reader.PublicationTemplates.ToListAsync());
        Assert.NotEmpty(await reader.PrintBatches.ToListAsync());
        Assert.Equal(await reader.PublicationTemplates.CountAsync(), await reader.CertificateTemplateDetails.CountAsync());
    }
}

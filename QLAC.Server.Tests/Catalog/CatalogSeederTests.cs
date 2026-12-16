using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class CatalogSeederTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private ModuleTestDatabase _database = null!;

    public async Task InitializeAsync() => _database = await host.CreateDatabaseAsync();

    public async Task DisposeAsync() => await _database.DisposeAsync();

    [Fact]
    public async Task Seeding_populates_catalog_and_is_idempotent()
    {
        await SeedAsync();
        await SeedAsync();

        await using var reader = _database.CreateCatalogContext();
        // The frontend resolves units, printers and serial schemas statically by id (reference-data.ts),
        // so the seeded rows must be the ones in scripts/seed-catalog-refs.sql.
        Assert.Equal(
            new[] { "Quyển", "Tập", "Tờ", "Thùng", "Thẻ" },
            await reader.PackagingUnits.OrderBy(u => u.Id).Select(u => u.Name).ToListAsync());
        Assert.Equal(7, await reader.SerialSchemas.CountAsync());
        Assert.Equal(3, await reader.Printers.CountAsync());
        Assert.NotEmpty(await reader.PublicationTemplates.ToListAsync());
        Assert.NotEmpty(await reader.PrintBatches.ToListAsync());
        Assert.Equal(await reader.PublicationTemplates.CountAsync(), await reader.CertificateTemplateDetails.CountAsync());
    }

    [Fact]
    public async Task Seeded_catalog_leaves_the_unused_serial_schemas_available()
    {
        await SeedAsync();

        // Each case is a serialized template a user creates from the UI right after a fresh start.
        foreach (var (schemaId, serialFrom, serialTo, quantity) in new[]
        {
            (1L, "250000001", "250002000", 2000),
            (6L, "AC-00001", "AC-00100", 100),
            (7L, "BM-00001", "BM-00050", 50),
        })
        {
            await using var scope = _database.CreateScope();
            var templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: $"SEED-{schemaId}",
                Version: 1,
                Name: $"Schema {schemaId}",
                PromulgationDecision: "QĐ-01",
                ApprovedAt: new DateOnly(2026, 12, 15),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: 1,
                ManagementUnitId: 3,
                TrackingMode: "SERIALIZED",
                PlyCount: 1,
                ContentMode: "BLANK",
                SerialSchemaId: schemaId));

            await scope.InvokeAsync<long>(new WritePrintBatchRequest(
                PrinterId: 1,
                PrintedOn: new DateOnly(2026, 12, 15),
                Quantity: quantity,
                QuantityUnitId: 1,
                UnitCost: 1,
                Currency: "VND",
                TemplateId: templateId,
                SerialFrom: serialFrom,
                SerialTo: serialTo));
        }
    }

    private async Task SeedAsync()
    {
        await using var db = _database.CreateCatalogContext();
        await CatalogSeeder.SeedAsync(db);
    }
}

using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class CatalogSeederTests : IAsyncLifetime
{
    private RepositoryTestDatabase _database = null!;

    public async Task InitializeAsync() => _database = await RepositoryTestDatabase.CreateAsync();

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
            await using var uow = _database.CreateUnitOfWork();
            var templateId = await uow.Catalog.CreateCertificateTemplateAsync(new PublicationTemplate
            {
                Code = $"SEED-{schemaId}",
                Version = 1,
                Name = $"Schema {schemaId}",
                ItemKind = "CERTIFICATE",
                Status = "ACTIVE",
                ApprovedAt = new(2026, 12, 15),
                PromulgationDecision = "QĐ-01",
                OwnershipScope = "HQ_SHARED",
                DistributionUnitId = 1,
                ManagementUnitId = 3
            }, new CertificateTemplateDetail
            {
                TrackingMode = "SERIALIZED",
                SerialSchemaId = schemaId,
                PlyCount = 1,
                ContentMode = "BLANK"
            });

            await uow.Catalog.RecordCompletedPrintBatchAsync(new PrintBatch
            {
                TemplateId = templateId,
                PrinterId = 1,
                QuantityUnitId = 1,
                Quantity = quantity,
                SerialFrom = serialFrom,
                SerialTo = serialTo,
                Currency = "VND",
                PrintedOn = new(2026, 12, 15),
                UnitCost = 1,
                Status = "COMPLETED"
            });
        }
    }

    private async Task SeedAsync()
    {
        await using var db = _database.CreateCatalogContext();
        await CatalogSeeder.SeedAsync(db);
    }
}

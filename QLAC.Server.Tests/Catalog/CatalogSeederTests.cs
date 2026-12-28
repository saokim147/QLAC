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
    public async Task Seeded_templates_and_print_batches_are_consistent()
    {
        await SeedAsync();

        await using var reader = _database.CreateCatalogContext();
        var templates = await reader.PublicationTemplates.Include(t => t.CertificateDetail).ToListAsync();
        var owners = templates.Where(t => t.OwnershipScope == "BRANCH_LOCKED").Select(t => t.OwnerUnitId!.Value).ToList();
        Assert.Contains(TestUnits.CompanyA, owners);
        Assert.Subset(TestUnits.All.ToHashSet(), owners.ToHashSet());

        foreach (var batch in await reader.PrintBatches.ToListAsync())
        {
            var template = templates.Single(t => t.Id == batch.TemplateId);
            Assert.True(batch.PrintedOn >= template.ApprovedAt);
            Assert.Contains($"/{template.ApprovedAt!.Value.Year}/", template.PromulgationDecision);
            if (template.CertificateDetail!.TrackingMode == "QUANTITY")
            {
                Assert.Equal(template.ManagementUnitId, batch.QuantityUnitId);
            }
        }
    }

    [Fact]
    public async Task Seeded_catalog_leaves_the_unused_serial_schemas_available()
    {
        await SeedAsync();
        await using var reader = _database.CreateCatalogContext();
        var unitId = await reader.PackagingUnits.Select(u => u.Id).FirstAsync();
        var printerId = await reader.Printers.Select(p => p.Id).FirstAsync();

        foreach (var (prefix, serialFrom, serialTo, quantity) in new[]
        {
            ("25", "250000001", "250002000", 2000),
            ("AC-", "AC-00001", "AC-00100", 100),
            ("BM-", "BM-00001", "BM-00050", 50),
        })
        {
            var schemaId = await reader.SerialSchemas.Where(s => s.Prefix == prefix).Select(s => s.Id).SingleAsync();
            await using var scope = _database.CreateScope();
            var templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: $"SEED-{prefix}",
                Version: 1,
                Name: $"Schema {prefix}",
                PromulgationDecision: "QĐ-01",
                ApprovedAt: new DateOnly(2026, 12, 15),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: unitId,
                ManagementUnitId: unitId,
                TrackingMode: "SERIALIZED",
                PlyCount: 1,
                ContentMode: "BLANK",
                SerialSchemaId: schemaId));

            await scope.InvokeAsync<long>(new WritePrintBatchRequest(
                PrinterId: printerId,
                PrintedOn: new DateOnly(2026, 12, 15),
                Quantity: quantity,
                QuantityUnitId: unitId,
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

using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using Testcontainers.PostgreSql;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class PrintBatchTests
{
    [Fact]
    public async Task Reusing_last_committed_serial_is_rejected()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:17-alpine").Build();
        await postgres.StartAsync();

        var options = new DbContextOptionsBuilder<CatalogDbContext>()
            .UseNpgsql(postgres.GetConnectionString())
            .Options;
        var unit = new PackagingUnit { Name = "Sheet" };
        var printer = new Printer { Name = "Printer", TaxCode = "123" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "CERT-", SequenceLength = 4 };
        long templateId, originalId;
        PrintBatch Batch(string from, string to, int quantity) => new()
        {
            TemplateId = templateId,
            PrinterId = printer.Id,
            QuantityUnitId = unit.Id,
            SerialFrom = from,
            SerialTo = to,
            Quantity = quantity,
            Currency = "VND",
            PrintedOn = new(2026, 12, 11),
            UnitCost = 1,
            Status = "COMPLETED"
        };

        await using (var db = new CatalogDbContext(options))
        {
            await db.Database.MigrateAsync();
            db.AddRange(unit, printer, schema);
            await db.SaveChangesAsync();
            var repo = new CatalogRepository(db);
            templateId = await repo.CreateCertificateTemplateAsync(new PublicationTemplate
            {
                Code = "A",
                Version = 1,
                Name = "Certificate",
                ItemKind = "CERTIFICATE",
                Status = "ACTIVE",
                ApprovedAt = new(2026, 12, 10),
                PromulgationDecision = "QD-01",
                OwnershipScope = "HQ_SHARED",
                DistributionUnitId = unit.Id,
                ManagementUnitId = unit.Id
            }, new CertificateTemplateDetail { TrackingMode = "SERIALIZED", SerialSchemaId = schema.Id, PlyCount = 1, ContentMode = "BLANK" });
            originalId = await repo.RecordCompletedPrintBatchAsync(Batch("CERT-0001", "CERT-0010", 10));
        }

        await using (var db = new CatalogDbContext(options))
            await Assert.ThrowsAsync<CatalogConflictException>(() => new CatalogRepository(db)
                .RecordCompletedPrintBatchAsync(Batch("CERT-0010", "CERT-0020", 11)));

        await using var reader = new CatalogDbContext(options);
        var saved = Assert.Single(await new CatalogRepository(reader).ListPrintBatchesAsync(default));
        Assert.Equal((originalId, "CERT-0001", "CERT-0010"), (saved.Id, saved.SerialFrom, saved.SerialTo));
    }
}

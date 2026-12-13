using System;
using System.IO;
using DotNet.Testcontainers.Builders;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class PrintBatchTests
{
    [Fact]
    public async System.Threading.Tasks.Task Reusing_last_committed_serial_is_rejected()
    {
        if (Environment.GetEnvironmentVariable("QLAC_CONTAINER_SCENARIO") != "serial-overlap")
        {
            await using var container = new ContainerBuilder("mcr.microsoft.com/dotnet/sdk:10.0.300")
                .WithResourceMapping(DirectoryPath.Of(AppContext.BaseDirectory), DirectoryPath.Of("/tests/"))
                .WithEnvironment("QLAC_CONTAINER_SCENARIO", "serial-overlap")
                .WithCommand("sleep", "infinity").Build();
                
            await container.StartAsync();
            var run = await container.ExecAsync(["dotnet", "vstest", "/tests/QLAC.Server.Tests.dll",
                $"--Tests:{typeof(PrintBatchTests).FullName}.{nameof(Reusing_last_committed_serial_is_rejected)}",
                "--", "RunConfiguration.TreatNoTestsAsError=true"]);
            Assert.True(run.ExitCode == 0, run.Stdout + run.Stderr);
            return;
        }

        var options = new DbContextOptionsBuilder<CatalogDbContext>().UseSqlite("Data Source=/tmp/catalog.db").Options;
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

using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class PrintBatchTests : IAsyncLifetime
{
    private RepositoryTestDatabase _database = null!;
    private long _unitId;
    private long _printerId;
    private long _templateId;
    private long _originalId;

    public async Task InitializeAsync()
    {
        _database = await RepositoryTestDatabase.CreateAsync();
        var unit = new PackagingUnit { Name = "Sheet" };
        var printer = new Printer { Name = "Printer", TaxCode = "123" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "CERT-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, printer, schema);
        _unitId = unit.Id;
        _printerId = printer.Id;

        await using (var uow = _database.CreateUnitOfWork())
        {
            _templateId = await uow.Catalog.CreateCertificateTemplateAsync(new PublicationTemplate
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
            }, new CertificateTemplateDetail
            {
                TrackingMode = "SERIALIZED",
                SerialSchemaId = schema.Id,
                PlyCount = 1,
                ContentMode = "BLANK"
            });
            _originalId = await uow.Catalog.RecordCompletedPrintBatchAsync(Batch("CERT-0001", "CERT-0010", 10));
        }
    }

    public async Task DisposeAsync()
    {
        if (_database is not null) await _database.DisposeAsync();
    }

    [Fact]
    public async Task Reusing_last_committed_serial_is_rejected()
    {
        await using (var uow = _database.CreateUnitOfWork())
        {
            await Assert.ThrowsAsync<CatalogConflictException>(() =>
                uow.Catalog.RecordCompletedPrintBatchAsync(Batch("CERT-0010", "CERT-0020", 11)));
        }

        await using var reader = _database.CreateUnitOfWork();
        var saved = Assert.Single(await reader.Catalog.ListPrintBatchesAsync(default));
        Assert.Equal((_originalId, "CERT-0001", "CERT-0010"), (saved.Id, saved.SerialFrom, saved.SerialTo));
    }

    private PrintBatch Batch(string from, string to, int quantity) => new()
    {
        TemplateId = _templateId,
        PrinterId = _printerId,
        QuantityUnitId = _unitId,
        SerialFrom = from,
        SerialTo = to,
        Quantity = quantity,
        Currency = "VND",
        PrintedOn = new(2026, 12, 11),
        UnitCost = 1,
        Status = "COMPLETED"
    };
}

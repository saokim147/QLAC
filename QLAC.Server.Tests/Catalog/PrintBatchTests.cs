using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class PrintBatchTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private ModuleTestDatabase _database = null!;
    private long _unitId;
    private long _printerId;
    private long _templateId;
    private long _originalId;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Sheet" };
        var printer = new Printer { Name = "Printer", TaxCode = "123" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "CERT-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, printer, schema);
        _unitId = unit.Id;
        _printerId = printer.Id;

        await using var scope = _database.CreateScope();
        _templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
            Code: "A",
            Version: 1,
            Name: "Certificate",
            PromulgationDecision: "QD-01",
            ApprovedAt: new DateOnly(2026, 12, 10),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unit.Id,
            ManagementUnitId: unit.Id,
            TrackingMode: "SERIALIZED",
            PlyCount: 1,
            ContentMode: "BLANK",
            SerialSchemaId: schema.Id));
        _originalId = await scope.InvokeAsync<long>(Batch("CERT-0001", "CERT-0010", 10));
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Reusing_last_committed_serial_is_rejected()
    {
        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CatalogConflictException>(() =>
                scope.InvokeAsync<long>(Batch("CERT-0010", "CERT-0020", 11)));
        }

        await using var reader = _database.CreateScope();
        var saved = Assert.Single(await reader.InvokeAsync<PrintBatch[]>(new ListPrintBatches()));
        Assert.Equal((_originalId, "CERT-0001", "CERT-0010"), (saved.Id, saved.SerialFrom, saved.SerialTo));
    }

    private WritePrintBatchRequest Batch(string from, string to, int quantity) => new(
        PrinterId: _printerId,
        PrintedOn: new DateOnly(2026, 12, 11),
        Quantity: quantity,
        QuantityUnitId: _unitId,
        UnitCost: 1,
        Currency: "VND",
        TemplateId: _templateId,
        SerialFrom: from,
        SerialTo: to);
}

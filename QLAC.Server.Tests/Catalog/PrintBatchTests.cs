using FluentValidation;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Commands;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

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

    [Fact]
    public async Task Batch_with_received_stock_cannot_be_edited_or_deleted()
    {
        await using (var scope = _database.CreateScope())
        {
            await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Headquarters, new DateOnly(2026, 12, 12), null,
                [new StockReceiptLineInput(_templateId, 1, _unitId, 1, _originalId, "CERT-0001", "CERT-0001")]));
        }

        await AssertRefusedAsync(new UpdatePrintBatch(_originalId, Batch("CERT-0001", "CERT-0005", 5)));
        await AssertRefusedAsync(new DeletePrintBatch(_originalId));

        await using var reader = _database.CreateScope();
        var saved = Assert.Single(await reader.InvokeAsync<PrintBatch[]>(new ListPrintBatches()));
        Assert.Equal(
            (_originalId, "CERT-0001", "CERT-0010", 10),
            (saved.Id, saved.SerialFrom, saved.SerialTo, saved.Quantity));

        async Task AssertRefusedAsync(object command)
        {
            await using var scope = _database.CreateScope();
            var refusal = await Assert.ThrowsAsync<CatalogConflictException>(() => scope.InvokeAsync<bool>(command));
            Assert.Equal(CatalogConflictException.PrintBatchStockReceived, refusal.Message);
        }
    }

    [Fact]
    public async Task Batch_without_received_stock_can_be_edited_and_deleted_while_another_batch_is_in_stock()
    {
        await using var scope = _database.CreateScope();
        var receivedId = await scope.InvokeAsync<long>(Batch("CERT-0011", "CERT-0020", 10));
        await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
            Headquarters, new DateOnly(2026, 12, 12), null,
            [new StockReceiptLineInput(_templateId, 10, _unitId, 1, receivedId, "CERT-0011", "CERT-0020")]));

        Assert.True(await scope.InvokeAsync<bool>(
            new UpdatePrintBatch(_originalId, Batch("CERT-0001", "CERT-0005", 5))));
        var edited = await scope.InvokeAsync<PrintBatch>(new GetPrintBatch(_originalId));
        Assert.Equal(("CERT-0005", 5), (edited.SerialTo, edited.Quantity));

        Assert.True(await scope.InvokeAsync<bool>(new DeletePrintBatch(_originalId)));
        Assert.Equal(receivedId, Assert.Single(await scope.InvokeAsync<PrintBatch[]>(new ListPrintBatches())).Id);
    }

    [Fact]
    public async Task Serialized_batch_shows_what_is_left_to_receive_until_all_of_it_is_in_stock()
    {
        Assert.Equal(("NOT_RECEIVED", 0L, "CERT-0001..CERT-0010"), await ReceivingAsync());

        await ReceiveAsync("CERT-0004", "CERT-0006");
        Assert.Equal(("PARTIALLY_RECEIVED", 3L, "CERT-0001..CERT-0003,CERT-0007..CERT-0010"), await ReceivingAsync());

        await ReceiveAsync("CERT-0001", "CERT-0003");
        await ReceiveAsync("CERT-0007", "CERT-0010");
        Assert.Equal(("FULLY_RECEIVED", 10L, ""), await ReceivingAsync());

        async Task ReceiveAsync(string from, string to)
        {
            await using var scope = _database.CreateScope();
            await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Headquarters, new DateOnly(2026, 12, 12), null,
                [new StockReceiptLineInput(_templateId, 1, _unitId, 1, _originalId, from, to)]));
        }

        async Task<(string, long, string)> ReceivingAsync()
        {
            await using var scope = _database.CreateScope();
            var receiving = Assert.Single(await scope.InvokeAsync<PrintBatch[]>(new ListPrintBatches())).Receiving!;
            Assert.Equal(10, receiving.Total);
            return (receiving.Status, receiving.Received,
                string.Join(",", receiving.RemainingSerials.Select(r => $"{r.SerialFrom}..{r.SerialTo}")));
        }
    }

    [Fact]
    public async Task Quantity_batch_adds_up_its_receipts_and_ignores_those_of_other_batches()
    {
        await using var scope = _database.CreateScope();
        var templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
            "Q", 1, "Quantity", "QD-02", new DateOnly(2026, 12, 10), "HQ_SHARED", _unitId, _unitId, "QUANTITY", 1, "BLANK"));
        var batchId = await _database.AddPrintBatchAsync(templateId, 100);
        var otherId = await _database.AddPrintBatchAsync(templateId, 100);

        await ReceiveAsync(batchId, 30);
        await ReceiveAsync(otherId, 100);
        Assert.Equal(("PARTIALLY_RECEIVED", 30L), await ReceivingAsync(batchId));
        Assert.Equal(("FULLY_RECEIVED", 100L), await ReceivingAsync(otherId));

        await ReceiveAsync(batchId, 70);
        Assert.Equal(("FULLY_RECEIVED", 100L), await ReceivingAsync(batchId));

        Task<long> ReceiveAsync(long id, int quantity) => scope.InvokeAsync<long>(new RecordStockReceiptRequest(
            Headquarters, new DateOnly(2026, 12, 12), null,
            [new StockReceiptLineInput(templateId, quantity, _unitId, 1, id)]));

        async Task<(string, long)> ReceivingAsync(long id)
        {
            var receiving = (await scope.InvokeAsync<PrintBatch>(new GetPrintBatch(id))).Receiving!;
            return (receiving.Status, receiving.Received);
        }
    }

    [Fact]
    public async Task Receipt_without_a_print_batch_is_rejected()
    {
        await using var scope = _database.CreateScope();
        var refusal = await Assert.ThrowsAsync<ValidationException>(() => scope.InvokeAsync<long>(new RecordStockReceiptRequest(
            Headquarters, new DateOnly(2026, 12, 12), null,
            [new StockReceiptLineInput(_templateId, 1, _unitId, 1, null, "CERT-0001", "CERT-0001")])));
        Assert.Contains(refusal.Errors, e => e.PropertyName == "Lines[0].PrintBatchId");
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

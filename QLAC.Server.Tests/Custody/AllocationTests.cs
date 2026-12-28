using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Custody;

public class AllocationTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private ModuleTestDatabase _database = null!;
    private long _hierarchyTemplateId;
    private long _hierarchyUnitId;

    public async Task InitializeAsync() => _database = await host.CreateDatabaseAsync();

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task Bridge_confirmation_merges_left_and_right_holdings_into_single_contiguous_range()
    {
        long unitId, templateId, batchId, leftAllocId, rightAllocId, bridgeAllocId;

        await using (var scope = _database.CreateScope())
        {
            var unit = new PackagingUnit { Name = "Book" };
            var printer = new Printer { Name = "Printer-01", TaxCode = "0300111222" };
            var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "CERT-", SequenceLength = 4 };
            await _database.SeedCatalogAsync(unit, printer, schema);
            unitId = unit.Id;

            templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: "67/2023M",
                Version: 1,
                Name: "Motorbike Certificate",
                PromulgationDecision: "QD-67",
                ApprovedAt: new DateOnly(2026, 12, 1),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: unit.Id,
                ManagementUnitId: unit.Id,
                TrackingMode: "SERIALIZED",
                PlyCount: 2,
                ContentMode: "WITH_CONTENT",
                SerialSchemaId: schema.Id));

            batchId = await scope.InvokeAsync<long>(new WritePrintBatchRequest(
                PrinterId: printer.Id,
                PrintedOn: new DateOnly(2026, 12, 5),
                Quantity: 10,
                QuantityUnitId: unit.Id,
                UnitCost: 4000m,
                Currency: "VND",
                TemplateId: templateId,
                SerialFrom: "CERT-0001",
                SerialTo: "CERT-0100"));

            await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN260001",
                ReceivingCustodianId: Headquarters,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "hq.accountant",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 10,
                        PackagingUnitId: unitId,
                        UnitPrice: 4000m,
                        PrintBatchId: batchId,
                        SerialFrom: "CERT-0001",
                        SerialTo: "CERT-0100")
                ]));
        }

        await using (var scope = _database.CreateScope())
        {
            leftAllocId = await scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-LEFT",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "amo.01",
                ReceivingAgentCode: "DL-001",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 2,
                        PackagingUnitId: unitId,
                        SerialFrom: "CERT-0001",
                        SerialTo: "CERT-0020")
                ]));
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(leftAllocId, CompanyA, "sales.dept.01")));

            rightAllocId = await scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-RIGHT",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "amo.01",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 2,
                        PackagingUnitId: unitId,
                        SerialFrom: "CERT-0041",
                        SerialTo: "CERT-0060")
                ]));
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(rightAllocId, CompanyA, "sales.dept.01")));
        }

        await using (var scope = _database.CreateScope())
        {
            var recipientBeforeBridge = await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA));
            Assert.Equal(
                [("CERT-0001", "CERT-0020"), ("CERT-0041", "CERT-0060")],
                recipientBeforeBridge.SerialHoldings.Select(h => (h.SerialFrom, h.SerialTo)).ToArray());
        }

        await using (var scope = _database.CreateScope())
        {
            bridgeAllocId = await scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-BRIDGE",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 8),
                RecordedBy: "amo.01",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 2,
                        PackagingUnitId: unitId,
                        SerialFrom: "CERT-0021",
                        SerialTo: "CERT-0040")
                ]));
        }

        await using (var scope = _database.CreateScope())
        {
            var senderStock = await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters));
            Assert.Equal(
                [
                    ("CERT-0021", "CERT-0040", "IN_TRANSIT", (long?)bridgeAllocId),
                    ("CERT-0061", "CERT-0100", "AVAILABLE", (long?)null)
                ],
                senderStock.SerialHoldings.Select(h => (h.SerialFrom, h.SerialTo, h.Status, h.LockedByAllocationId)).ToArray());
            Assert.Equal(2, (await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA))).SerialHoldings.Length);
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(bridgeAllocId, CompanyA, "sales.dept.01")));
        }

        await using (var scope = _database.CreateScope())
        {
            var senderHolding = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters))).SerialHoldings);
            Assert.Equal(("CERT-0061", "CERT-0100", "AVAILABLE", (long?)null),
                (senderHolding.SerialFrom, senderHolding.SerialTo, senderHolding.Status, senderHolding.LockedByAllocationId));

            var merged = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA))).SerialHoldings);
            Assert.Equal((1L, 60L, "CERT-0001", "CERT-0060", "AVAILABLE", (long?)null),
                (merged.SeqFrom, merged.SeqTo, merged.SerialFrom, merged.SerialTo, merged.Status, merged.LockedByAllocationId));
        }
    }

    [Fact]
    public async Task Multi_line_receipt_and_multi_line_allocation_split_single_holding_and_reject_internal_overlaps()
    {
        long unitId, templateId, allocationId;

        await using (var scope = _database.CreateScope())
        {
            var unit = new PackagingUnit { Name = "Book" };
            var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "ML-", SequenceLength = 4 };
            await _database.SeedCatalogAsync(unit, schema);
            unitId = unit.Id;

            templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: "ML-01",
                Version: 1,
                Name: "Multi-line Certificate",
                PromulgationDecision: "QD-ML",
                ApprovedAt: new DateOnly(2026, 12, 1),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: unit.Id,
                ManagementUnitId: unit.Id,
                TrackingMode: "SERIALIZED",
                PlyCount: 1,
                ContentMode: "BLANK",
                SerialSchemaId: schema.Id));

            await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-ML-01",
                ReceivingCustodianId: Headquarters,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "hq",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 5,
                        PackagingUnitId: unitId,
                        UnitPrice: 1000m,
                        SerialFrom: "ML-0001",
                        SerialTo: "ML-0050"),
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 5,
                        PackagingUnitId: unitId,
                        UnitPrice: 1000m,
                        SerialFrom: "ML-0051",
                        SerialTo: "ML-0100")
                ]));
        }

        await using (var scope = _database.CreateScope())
        {
            var mergedReceiptHolding = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters))).SerialHoldings);
            Assert.Equal(("ML-0001", "ML-0100", "AVAILABLE"),
                (mergedReceiptHolding.SerialFrom, mergedReceiptHolding.SerialTo, mergedReceiptHolding.Status));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CustodyConflictException>(() => scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-ML-OVERLAP",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "hq",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 2,
                        PackagingUnitId: unitId,
                        SerialFrom: "ML-0011",
                        SerialTo: "ML-0030"),
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 2,
                        PackagingUnitId: unitId,
                        SerialFrom: "ML-0030",
                        SerialTo: "ML-0049")
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.Empty(await scope.InvokeAsync<Allocation[]>(new ListAllocations()));
            var intact = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters))).SerialHoldings);
            Assert.Equal(("ML-0001", "ML-0100"), (intact.SerialFrom, intact.SerialTo));
        }

        await using (var scope = _database.CreateScope())
        {
            allocationId = await scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-ML-VALID",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "hq",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 1,
                        PackagingUnitId: unitId,
                        SerialFrom: "ML-0011",
                        SerialTo: "ML-0020"),
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 2,
                        PackagingUnitId: unitId,
                        SerialFrom: "ML-0051",
                        SerialTo: "ML-0070")
                ]));
        }

        await using (var scope = _database.CreateScope())
        {
            var senderSlices = (await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters))).SerialHoldings;
            Assert.Equal(
                [
                    ("ML-0001", "ML-0010", "AVAILABLE"),
                    ("ML-0011", "ML-0020", "IN_TRANSIT"),
                    ("ML-0021", "ML-0050", "AVAILABLE"),
                    ("ML-0051", "ML-0070", "IN_TRANSIT"),
                    ("ML-0071", "ML-0100", "AVAILABLE")
                ],
                senderSlices.Select(h => (h.SerialFrom, h.SerialTo, h.Status)).ToArray());
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, CompanyA, "custodian-2")));
        }

        await using (var scope = _database.CreateScope())
        {
            var recipientSlices = (await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA))).SerialHoldings;
            Assert.Equal(
                [("ML-0011", "ML-0020", "AVAILABLE"), ("ML-0051", "ML-0070", "AVAILABLE")],
                recipientSlices.Select(h => (h.SerialFrom, h.SerialTo, h.Status)).ToArray());
        }
    }

    [Fact]
    public async Task Quantity_tracked_stock_enforces_branch_owner_print_batch_cap_and_balance_limits()
    {
        long sheetUnitId, boxUnitId, templateId, batchId, allocationId;

        await using (var scope = _database.CreateScope())
        {
            var sheet = new PackagingUnit { Name = "Sheet" };
            var box = new PackagingUnit { Name = "Box" };
            var printer = new Printer { Name = "Branch Printer", TaxCode = "0399887766" };
            await _database.SeedCatalogAsync(sheet, box, printer);
            sheetUnitId = sheet.Id;
            boxUnitId = box.Id;

            templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: "BMVT-SKGV",
                Version: 1,
                Name: "Unserialized Group Health Certificate",
                PromulgationDecision: "QD-BMVT",
                ApprovedAt: new DateOnly(2026, 12, 1),
                OwnershipScope: "BRANCH_LOCKED",
                DistributionUnitId: box.Id,
                ManagementUnitId: sheet.Id,
                TrackingMode: "QUANTITY",
                PlyCount: 1,
                ContentMode: "BLANK",
                OwnerUnitId: CompanyA));

            batchId = await scope.InvokeAsync<long>(new WritePrintBatchRequest(
                PrinterId: printer.Id,
                PrintedOn: new DateOnly(2026, 12, 5),
                Quantity: 100,
                QuantityUnitId: sheet.Id,
                UnitCost: 500m,
                Currency: "VND",
                TemplateId: templateId));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CustodyConflictException>(() => scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-WRONG-OWNER",
                ReceivingCustodianId: CompanyB,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "other.branch",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 50,
                        PackagingUnitId: sheetUnitId,
                        UnitPrice: 500m,
                        PrintBatchId: batchId)
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<ValidationException>(() => scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-WRONG-UNIT",
                ReceivingCustodianId: CompanyA,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "branch.clerk",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 10,
                        PackagingUnitId: boxUnitId,
                        UnitPrice: 500m,
                        PrintBatchId: batchId)
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.Empty(await scope.InvokeAsync<StockReceipt[]>(new ListStockReceipts()));
            Assert.Empty((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA))).QuantityBalances);
        }

        await using (var scope = _database.CreateScope())
        {
            await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-QTY-01",
                ReceivingCustodianId: CompanyA,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "branch.clerk",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 100,
                        PackagingUnitId: sheetUnitId,
                        UnitPrice: 500m,
                        PrintBatchId: batchId)
                ]));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CustodyConflictException>(() => scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-QTY-OVER",
                ReceivingCustodianId: CompanyA,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "branch.clerk",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 1,
                        PackagingUnitId: sheetUnitId,
                        UnitPrice: 500m,
                        PrintBatchId: batchId)
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CustodyConflictException>(() => scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-QTY-OVER",
                FromCustodianId: CompanyA,
                ToCustodianId: DepartmentA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "branch.clerk",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 101,
                        PackagingUnitId: sheetUnitId)
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            allocationId = await scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-QTY-01",
                FromCustodianId: CompanyA,
                ToCustodianId: DepartmentA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "branch.clerk",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 35,
                        PackagingUnitId: sheetUnitId)
                ]));
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, DepartmentA, "officer.101")));
        }

        await using (var scope = _database.CreateScope())
        {
            var senderBalance = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA))).QuantityBalances);
            var recipientBalance = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(DepartmentA))).QuantityBalances);
            Assert.Equal((65, 0), (senderBalance.AvailableQuantity, senderBalance.InTransitQuantity));
            Assert.Equal((35, 0), (recipientBalance.AvailableQuantity, recipientBalance.InTransitQuantity));
        }
    }

    [Fact]
    public async Task Serial_boundary_and_state_conflicts_leave_database_and_changetracker_clean()
    {
        long bookUnitId, templateId, batchId, lockedAllocationId, recoveredAllocationId;

        await using (var scope = _database.CreateScope())
        {
            var book = new PackagingUnit { Name = "Book" };
            var printer = new Printer { Name = "Printer", TaxCode = "0312345678" };
            var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "S-", SequenceLength = 4 };
            await _database.SeedCatalogAsync(book, printer, schema);
            bookUnitId = book.Id;

            templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: "T-LOCK",
                Version: 1,
                Name: "Locked Serial Test",
                PromulgationDecision: "QD-LOCK",
                ApprovedAt: new DateOnly(2026, 12, 1),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: book.Id,
                ManagementUnitId: book.Id,
                TrackingMode: "SERIALIZED",
                PlyCount: 1,
                ContentMode: "BLANK",
                SerialSchemaId: schema.Id));

            batchId = await scope.InvokeAsync<long>(new WritePrintBatchRequest(
                PrinterId: printer.Id,
                PrintedOn: new DateOnly(2026, 12, 5),
                Quantity: 3,
                QuantityUnitId: book.Id,
                UnitCost: 100m,
                Currency: "VND",
                TemplateId: templateId,
                SerialFrom: "S-0001",
                SerialTo: "S-0030"));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CustodyConflictException>(() => scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-OUT-OF-BATCH",
                ReceivingCustodianId: Headquarters,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "hq",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 5,
                        PackagingUnitId: bookUnitId,
                        UnitPrice: 100m,
                        PrintBatchId: batchId,
                        SerialFrom: "S-0001",
                        SerialTo: "S-0035")
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<ValidationException>(() => scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-BAD-RATIO",
                ReceivingCustodianId: Headquarters,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "hq",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 7,
                        PackagingUnitId: bookUnitId,
                        UnitPrice: 100m,
                        PrintBatchId: batchId,
                        SerialFrom: "S-0001",
                        SerialTo: "S-0030")
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-LOCK-01",
                ReceivingCustodianId: Headquarters,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "hq",
                Lines:
                [
                    new StockReceiptLineInput(
                        TemplateId: templateId,
                        Quantity: 3,
                        PackagingUnitId: bookUnitId,
                        UnitPrice: 100m,
                        PrintBatchId: batchId,
                        SerialFrom: "S-0001",
                        SerialTo: "S-0030")
                ]));

            lockedAllocationId = await scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-LOCK-01",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "hq",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 1,
                        PackagingUnitId: bookUnitId,
                        SerialFrom: "S-0011",
                        SerialTo: "S-0020")
                ]));
        }

        await using (var scope = _database.CreateScope())
        await using (var custodyDb = _database.CreateCustodyContext())
        {
            var failedAllocation = new CreateAllocationRequest(
                Code: "CP-LOCK-FAIL",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyB,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "hq",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 1,
                        PackagingUnitId: bookUnitId,
                        SerialFrom: "S-0015",
                        SerialTo: "S-0024")
                ]);

            var systemActor = new ScopedCurrentActorAccessor { Current = ActorContext.System };
            await Assert.ThrowsAsync<CustodyConflictException>(() =>
                CreateAllocationHandler.Handle(failedAllocation, custodyDb, scope.Bus, systemActor, default));
            Assert.Empty(custodyDb.ChangeTracker.Entries());

            recoveredAllocationId = await CreateAllocationHandler.Handle(new CreateAllocationRequest(
                Code: "CP-RECOVERED",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyB,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "hq",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 1,
                        PackagingUnitId: bookUnitId,
                        SerialFrom: "S-0001",
                        SerialTo: "S-0010")
                ]), custodyDb, scope.Bus, systemActor, default);
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CustodyConflictException>(() =>
                scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(lockedAllocationId, CompanyB, "intruder")));
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(lockedAllocationId, CompanyA, "custodian-2")));
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(recoveredAllocationId, CompanyB, "custodian-3")));
        }

        await using (var scope = _database.CreateScope())
        {
            await Assert.ThrowsAsync<CustodyConflictException>(() =>
                scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(lockedAllocationId, CompanyA, "custodian-2")));
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.True(await scope.InvokeAsync<bool>(new RetireCertificateTemplate(templateId)));

            await Assert.ThrowsAsync<CustodyConflictException>(() => scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-RETIRED",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 8),
                RecordedBy: "hq",
                Lines:
                [
                    new AllocationLineInput(
                        TemplateId: templateId,
                        Quantity: 1,
                        PackagingUnitId: bookUnitId,
                        SerialFrom: "S-0021",
                        SerialTo: "S-0030")
                ])));
        }

        await using (var scope = _database.CreateScope())
        {
            var allocations = await scope.InvokeAsync<Allocation[]>(new ListAllocations());
            Assert.Equal(["CP-LOCK-01", "CP-RECOVERED"], allocations.Select(a => a.Code).ToArray());

            var senderRemaining = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters))).SerialHoldings);
            Assert.Equal(("S-0021", "S-0030", "AVAILABLE"),
                (senderRemaining.SerialFrom, senderRemaining.SerialTo, senderRemaining.Status));

            var custodian2 = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA))).SerialHoldings);
            Assert.Equal(("S-0011", "S-0020", "AVAILABLE"),
                (custodian2.SerialFrom, custodian2.SerialTo, custodian2.Status));

            var custodian3 = Assert.Single((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyB))).SerialHoldings);
            Assert.Equal(("S-0001", "S-0010", "AVAILABLE"),
                (custodian3.SerialFrom, custodian3.SerialTo, custodian3.Status));
        }
    }

    [Fact]
    public async Task Stock_cannot_be_received_into_an_unknown_unit()
    {
        await StockHeadquartersAndCompanyAsync();

        var unknownReceiver = await Assert.ThrowsAsync<ValidationException>(() => ReceiveAsync(TestIds.Missing));

        Assert.Equal("ReceivingCustodianId", Assert.Single(unknownReceiver.Errors).PropertyName);
        Assert.Equal(new[] { Headquarters, CompanyA }.Order(), (await InvokeAsync<StockReceipt[]>(new ListStockReceipts())).Select(r => r.ReceivingCustodianId).Order());
    }

    public static TheoryData<long, long> UnitsThatAreNotADirectSubordinate => new()
    {
        { Headquarters, DepartmentA },
        { CompanyA, CompanyB },
        { CompanyA, Headquarters },
        { CompanyA, DepartmentB },
    };

    [Theory]
    [MemberData(nameof(UnitsThatAreNotADirectSubordinate))]
    public async Task Stock_goes_only_to_a_direct_subordinate(long from, long to)
    {
        await StockHeadquartersAndCompanyAsync();

        await Assert.ThrowsAsync<CustodyConflictException>(() => AllocateAsync(from, to));

        Assert.Empty(await InvokeAsync<Allocation[]>(new ListAllocations()));
    }

    public static TheoryData<long, long, string> UnknownUnits => new()
    {
        { TestIds.Missing, CompanyA, "FromCustodianId" },
        { Headquarters, TestIds.Missing, "ToCustodianId" },
    };

    [Theory]
    [MemberData(nameof(UnknownUnits))]
    public async Task Allocating_from_or_to_an_unknown_unit_names_the_field(long from, long to, string field)
    {
        await StockHeadquartersAndCompanyAsync();

        var error = await Assert.ThrowsAsync<ValidationException>(() => AllocateAsync(from, to));

        Assert.Equal(field, Assert.Single(error.Errors).PropertyName);
        Assert.Empty(await InvokeAsync<Allocation[]>(new ListAllocations()));
    }

    [Fact]
    public async Task Branch_locked_stock_stays_with_its_branch()
    {
        await StockHeadquartersAndCompanyAsync();

        await using (var db = _database.CreateCatalogContext())
        {
            var template = await db.PublicationTemplates.SingleAsync(t => t.Id == _hierarchyTemplateId);
            (template.OwnershipScope, template.OwnerUnitId) = ("BRANCH_LOCKED", CompanyA);
            await db.SaveChangesAsync();
        }

        var refused = await Assert.ThrowsAsync<CustodyConflictException>(() => AllocateAsync(Headquarters, CompanyB));
        Assert.StartsWith("Line 1: branch-locked stock", refused.Message);
        Assert.Empty(await InvokeAsync<Allocation[]>(new ListAllocations()));

        await AllocateAsync(Headquarters, CompanyA);
        await AllocateAsync(CompanyA, DepartmentA);
        Assert.Equal(2, (await InvokeAsync<Allocation[]>(new ListAllocations())).Length);
    }

    [Theory]
    [InlineData("SP-0001", "SP-0010", "SP-0011..SP-0030")]
    [InlineData("SP-0011", "SP-0020", "SP-0001..SP-0010,SP-0021..SP-0030")]
    [InlineData("SP-0021", "SP-0030", "SP-0001..SP-0020")]
    [InlineData("SP-0001", "SP-0030", "")]
    public async Task Allocating_part_of_a_holding_leaves_the_rest_available_and_moves_only_the_requested_serials(
        string serialFrom, string serialTo, string expectedRemaining)
    {
        var quantity = expectedRemaining.Length == 0 ? 3 : 1;
        long unitId, templateId, allocationId;

        await using (var scope = _database.CreateScope())
        {
            var unit = new PackagingUnit { Name = "Book" };
            var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "SP-", SequenceLength = 4 };
            await _database.SeedCatalogAsync(unit, schema);
            unitId = unit.Id;

            templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: "SP-01",
                Version: 1,
                Name: "Split Certificate",
                PromulgationDecision: "QD-SP",
                ApprovedAt: new DateOnly(2026, 12, 1),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: unitId,
                ManagementUnitId: unitId,
                TrackingMode: "SERIALIZED",
                PlyCount: 1,
                ContentMode: "BLANK",
                SerialSchemaId: schema.Id));

            await scope.InvokeAsync<long>(new RecordStockReceiptRequest(
                Code: "PN-SP-01",
                ReceivingCustodianId: Headquarters,
                ReceivedOn: new DateOnly(2026, 12, 6),
                RecordedBy: "hq",
                Lines: [new StockReceiptLineInput(templateId, 3, unitId, 1000m, null, "SP-0001", "SP-0030")]));
        }

        await using (var scope = _database.CreateScope())
        {
            allocationId = await scope.InvokeAsync<long>(new CreateAllocationRequest(
                Code: "CP-SP-01",
                FromCustodianId: Headquarters,
                ToCustodianId: CompanyA,
                AllocatedOn: new DateOnly(2026, 12, 7),
                RecordedBy: "hq",
                Lines: [new AllocationLineInput(templateId, quantity, unitId, serialFrom, serialTo)]));
        }

        await using (var scope = _database.CreateScope())
        {
            var sender = (await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters))).SerialHoldings;
            Assert.Equal(expectedRemaining, Ranges(sender.Where(h => h.Status == "AVAILABLE")));
            var locked = Assert.Single(sender, h => h.Status == "IN_TRANSIT");
            Assert.Equal((serialFrom, serialTo, (long?)allocationId),
                (locked.SerialFrom, locked.SerialTo, locked.LockedByAllocationId));
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.True(await scope.InvokeAsync<bool>(new ConfirmAllocationReceipt(allocationId, CompanyA)));
        }

        await using (var scope = _database.CreateScope())
        {
            Assert.Equal(expectedRemaining,
                Ranges((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(Headquarters))).SerialHoldings));
            Assert.Equal($"{serialFrom}..{serialTo}",
                Ranges((await scope.InvokeAsync<CustodianStock>(new GetCustodianStock(CompanyA))).SerialHoldings));
        }

        static string Ranges(IEnumerable<SerialHolding> holdings) =>
            string.Join(",", holdings.Select(h => $"{h.SerialFrom}..{h.SerialTo}"));
    }

    private async Task StockHeadquartersAndCompanyAsync()
    {
        var unit = new PackagingUnit { Name = "Sheet" };
        await _database.SeedCatalogAsync(unit);
        _hierarchyUnitId = unit.Id;
        _hierarchyTemplateId = await InvokeAsync<long>(new CreateCertificateTemplateRequest(
            Code: "HIER",
            Version: 1,
            Name: "Hierarchy Certificate",
            PromulgationDecision: "QD-HIER",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unit.Id,
            ManagementUnitId: unit.Id,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK"));
        await ReceiveAsync(Headquarters);
        await ReceiveAsync(CompanyA);
    }

    private Task<long> ReceiveAsync(long custodianId) => InvokeAsync<long>(new RecordStockReceiptRequest(
        $"PN-{custodianId}", custodianId, new DateOnly(2026, 12, 6), null,
        [new StockReceiptLineInput(_hierarchyTemplateId, 100, _hierarchyUnitId, 500m)]));

    private Task<long> AllocateAsync(long from, long to) => InvokeAsync<long>(new CreateAllocationRequest(
        $"CP-{from}-{to}", from, to, new DateOnly(2026, 12, 7), null,
        [new AllocationLineInput(_hierarchyTemplateId, 10, _hierarchyUnitId)]));

    private async Task<T> InvokeAsync<T>(object message)
    {
        await using var scope = _database.CreateScope();
        return await scope.InvokeAsync<T>(message);
    }
}

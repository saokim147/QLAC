using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using FluentValidation;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Repository;
using Xunit;

namespace QLAC.Server.Tests.Custody;

public class AllocationTests
{
    [Fact]
    public async Task Bridge_confirmation_merges_left_and_right_holdings_into_single_contiguous_range()
    {
        if (await ContainerTestRunner.TryRunInContainerAsync(typeof(AllocationTests), 
            nameof(Bridge_confirmation_merges_left_and_right_holdings_into_single_contiguous_range)))
        {
            return;
        }

        var dbPath = NewTempDbPath();
        try
        {
            var (catalogOptions, custodyOptions) = CreateOptions(dbPath);
            long unitId, templateId, batchId, leftAllocId, rightAllocId, bridgeAllocId;

            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                await MigrateSharedDatabaseAsync(catalogDb, custodyDb);

                var unit = new PackagingUnit { Name = "Book" };
                var printer = new Printer { Name = "Printer-01", TaxCode = "0300111222" };
                var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "CERT-", SequenceLength = 4 };
                catalogDb.AddRange(unit, printer, schema);
                await catalogDb.SaveChangesAsync();
                unitId = unit.Id;

                var catalogRepo = new CatalogRepository(catalogDb);
                templateId = await catalogRepo.CreateCertificateTemplateAsync(new PublicationTemplate
                {
                    Code = "67/2023M",
                    Version = 1,
                    Name = "Motorbike Certificate",
                    ItemKind = "CERTIFICATE",
                    Status = "ACTIVE",
                    ApprovedAt = new(2026, 12, 1),
                    PromulgationDecision = "QD-67",
                    OwnershipScope = "HQ_SHARED",
                    DistributionUnitId = unit.Id,
                    ManagementUnitId = unit.Id
                }, new CertificateTemplateDetail
                {
                    TrackingMode = "SERIALIZED",
                    SerialSchemaId = schema.Id,
                    PlyCount = 2,
                    ContentMode = "WITH_CONTENT"
                });

                batchId = await catalogRepo.RecordCompletedPrintBatchAsync(new PrintBatch
                {
                    TemplateId = templateId,
                    PrinterId = printer.Id,
                    PrintedOn = new(2026, 12, 5),
                    Quantity = 10,
                    QuantityUnitId = unit.Id,
                    UnitCost = 4000m,
                    Currency = "VND",
                    SerialFrom = "CERT-0001",
                    SerialTo = "CERT-0100",
                    Status = "COMPLETED"
                });

                var custodyRepo = new CustodyRepository(custodyDb, catalogRepo);
                await custodyRepo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN260001",
                    ReceivingCustodianId = 1,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "hq.accountant",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 10,
                            PackagingUnitId = unitId,
                            SerialFrom = "CERT-0001",
                            SerialTo = "CERT-0100",
                            UnitPrice = 4000m
                        }
                    ]
                });
            }

            // Phase 1: allocate and confirm left wing (0001..0020) and non-adjacent right wing (0041..0060)
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                leftAllocId = await repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-LEFT",
                    FromCustodianId = 1,
                    ToCustodianId = 2,
                    ReceivingAgentCode = "DL-001",
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "amo.01",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 2,
                            PackagingUnitId = unitId,
                            SerialFrom = "CERT-0001",
                            SerialTo = "CERT-0020"
                        }
                    ]
                });
                Assert.True(await repo.ConfirmAllocationReceiptAsync(leftAllocId, 2, "sales.dept.01"));

                rightAllocId = await repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-RIGHT",
                    FromCustodianId = 1,
                    ToCustodianId = 2,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "amo.01",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 2,
                            PackagingUnitId = unitId,
                            SerialFrom = "CERT-0041",
                            SerialTo = "CERT-0060"
                        }
                    ]
                });
                Assert.True(await repo.ConfirmAllocationReceiptAsync(rightAllocId, 2, "sales.dept.01"));
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var recipientBeforeBridge = await repo.GetCustodianStockAsync(2);
                Assert.Equal(
                    [("CERT-0001", "CERT-0020"), ("CERT-0041", "CERT-0060")],
                    recipientBeforeBridge.SerialHoldings.Select(h => (h.SerialFrom, h.SerialTo)).ToArray());
            }

            // Phase 2: allocate middle bridge (0021..0040) - verify IN_TRANSIT before confirmation
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                bridgeAllocId = await repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-BRIDGE",
                    FromCustodianId = 1,
                    ToCustodianId = 2,
                    AllocatedOn = new(2026, 12, 8),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "amo.01",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 2,
                            PackagingUnitId = unitId,
                            SerialFrom = "CERT-0021",
                            SerialTo = "CERT-0040"
                        }
                    ]
                });
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var senderStock = await repo.GetCustodianStockAsync(1);
                Assert.Equal(
                    [
                        ("CERT-0021", "CERT-0040", "IN_TRANSIT", (long?)bridgeAllocId),
                        ("CERT-0061", "CERT-0100", "AVAILABLE", (long?)null)
                    ],
                    senderStock.SerialHoldings.Select(h => (h.SerialFrom, h.SerialTo, h.Status, h.LockedByAllocationId)).ToArray());
                Assert.Equal(2, (await repo.GetCustodianStockAsync(2)).SerialHoldings.Length);
            }

            // Phase 3: confirm bridge -> must merge left (0001..0020) + bridge (0021..0040) + right (0041..0060) into one row
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                Assert.True(await repo.ConfirmAllocationReceiptAsync(bridgeAllocId, 2, "sales.dept.01"));
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var senderHolding = Assert.Single((await repo.GetCustodianStockAsync(1)).SerialHoldings);
                Assert.Equal(("CERT-0061", "CERT-0100", "AVAILABLE", (long?)null),
                    (senderHolding.SerialFrom, senderHolding.SerialTo, senderHolding.Status, senderHolding.LockedByAllocationId));

                var merged = Assert.Single((await repo.GetCustodianStockAsync(2)).SerialHoldings);
                Assert.Equal((1L, 60L, "CERT-0001", "CERT-0060", "AVAILABLE", (long?)null),
                    (merged.SeqFrom, merged.SeqTo, merged.SerialFrom, merged.SerialTo, merged.Status, merged.LockedByAllocationId));
            }
        }
        finally
        {
            DeleteDbFiles(dbPath);
        }
    }

    [Fact]
    public async Task Multi_line_receipt_and_multi_line_allocation_split_single_holding_and_reject_internal_overlaps()
    {
        if (await ContainerTestRunner.TryRunInContainerAsync(typeof(AllocationTests), nameof(Multi_line_receipt_and_multi_line_allocation_split_single_holding_and_reject_internal_overlaps)))
        {
            return;
        }

        var dbPath = NewTempDbPath();
        try
        {
            var (catalogOptions, custodyOptions) = CreateOptions(dbPath);
            long unitId, templateId, allocationId;

            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                await MigrateSharedDatabaseAsync(catalogDb, custodyDb);

                var unit = new PackagingUnit { Name = "Book" };
                var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "ML-", SequenceLength = 4 };
                catalogDb.AddRange(unit, schema);
                await catalogDb.SaveChangesAsync();
                unitId = unit.Id;

                var catalogRepo = new CatalogRepository(catalogDb);
                templateId = await catalogRepo.CreateCertificateTemplateAsync(new PublicationTemplate
                {
                    Code = "ML-01",
                    Version = 1,
                    Name = "Multi-line Certificate",
                    ItemKind = "CERTIFICATE",
                    Status = "ACTIVE",
                    ApprovedAt = new(2026, 12, 1),
                    PromulgationDecision = "QD-ML",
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

                var custodyRepo = new CustodyRepository(custodyDb, catalogRepo);
                await custodyRepo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-ML-01",
                    ReceivingCustodianId = 1,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "hq",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            TemplateId = templateId,
                            Quantity = 5,
                            PackagingUnitId = unitId,
                            SerialFrom = "ML-0001",
                            SerialTo = "ML-0050",
                            UnitPrice = 1000m
                        },
                        new StockReceiptLine
                        {
                            TemplateId = templateId,
                            Quantity = 5,
                            PackagingUnitId = unitId,
                            SerialFrom = "ML-0051",
                            SerialTo = "ML-0100",
                            UnitPrice = 1000m
                        }
                    ]
                });
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var mergedReceiptHolding = Assert.Single((await repo.GetCustodianStockAsync(1)).SerialHoldings);
                Assert.Equal(("ML-0001", "ML-0100", "AVAILABLE"),
                    (mergedReceiptHolding.SerialFrom, mergedReceiptHolding.SerialTo, mergedReceiptHolding.Status));
            }

            // Reject internal overlap between two lines in the same allocation voucher
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<CustodyConflictException>(() => repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-ML-OVERLAP",
                    FromCustodianId = 1,
                    ToCustodianId = 2,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "hq",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 2,
                            PackagingUnitId = unitId,
                            SerialFrom = "ML-0011",
                            SerialTo = "ML-0030"
                        },
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 2,
                            PackagingUnitId = unitId,
                            SerialFrom = "ML-0030",
                            SerialTo = "ML-0049"
                        }
                    ]
                }));
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                Assert.Empty(await repo.ListAllocationsAsync());
                var intact = Assert.Single((await repo.GetCustodianStockAsync(1)).SerialHoldings);
                Assert.Equal(("ML-0001", "ML-0100"), (intact.SerialFrom, intact.SerialTo));
            }

            // Carve two separate slices from the same [0001..0100] holding in a single voucher
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                allocationId = await repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-ML-VALID",
                    FromCustodianId = 1,
                    ToCustodianId = 2,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "hq",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 1,
                            PackagingUnitId = unitId,
                            SerialFrom = "ML-0011",
                            SerialTo = "ML-0020"
                        },
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 2,
                            PackagingUnitId = unitId,
                            SerialFrom = "ML-0051",
                            SerialTo = "ML-0070"
                        }
                    ]
                });
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var senderSlices = (await repo.GetCustodianStockAsync(1)).SerialHoldings;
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

            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                Assert.True(await repo.ConfirmAllocationReceiptAsync(allocationId, 2, "custodian-2"));
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var recipientSlices = (await repo.GetCustodianStockAsync(2)).SerialHoldings;
                Assert.Equal(
                    [("ML-0011", "ML-0020", "AVAILABLE"), ("ML-0051", "ML-0070", "AVAILABLE")],
                    recipientSlices.Select(h => (h.SerialFrom, h.SerialTo, h.Status)).ToArray());
            }
        }
        finally
        {
            DeleteDbFiles(dbPath);
        }
    }

    [Fact]
    public async Task Quantity_tracked_stock_enforces_branch_owner_print_batch_cap_and_balance_limits()
    {
        if (await ContainerTestRunner.TryRunInContainerAsync(typeof(AllocationTests), nameof(Quantity_tracked_stock_enforces_branch_owner_print_batch_cap_and_balance_limits)))
        {
            return;
        }

        var dbPath = NewTempDbPath();
        try
        {
            var (catalogOptions, custodyOptions) = CreateOptions(dbPath);
            long sheetUnitId, boxUnitId, templateId, batchId, allocationId;

            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                await MigrateSharedDatabaseAsync(catalogDb, custodyDb);

                var sheet = new PackagingUnit { Name = "Sheet" };
                var box = new PackagingUnit { Name = "Box" };
                var printer = new Printer { Name = "Branch Printer", TaxCode = "0399887766" };
                catalogDb.AddRange(sheet, box, printer);
                await catalogDb.SaveChangesAsync();
                sheetUnitId = sheet.Id;
                boxUnitId = box.Id;

                var catalogRepo = new CatalogRepository(catalogDb);
                templateId = await catalogRepo.CreateCertificateTemplateAsync(new PublicationTemplate
                {
                    Code = "BMVT-SKGV",
                    Version = 1,
                    Name = "Unserialized Group Health Certificate",
                    ItemKind = "CERTIFICATE",
                    Status = "ACTIVE",
                    ApprovedAt = new(2026, 12, 1),
                    PromulgationDecision = "QD-BMVT",
                    OwnershipScope = "BRANCH_LOCKED",
                    OwnerUnitId = 10,
                    DistributionUnitId = box.Id,
                    ManagementUnitId = sheet.Id
                }, new CertificateTemplateDetail
                {
                    TrackingMode = "QUANTITY",
                    PlyCount = 1,
                    ContentMode = "BLANK"
                });

                batchId = await catalogRepo.RecordCompletedPrintBatchAsync(new PrintBatch
                {
                    TemplateId = templateId,
                    PrinterId = printer.Id,
                    PrintedOn = new(2026, 12, 5),
                    Quantity = 100,
                    QuantityUnitId = sheet.Id,
                    UnitCost = 500m,
                    Currency = "VND",
                    Status = "COMPLETED"
                });
            }

            // Reject receiving BRANCH_LOCKED template into a different custodian (99 != 10)
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<CustodyConflictException>(() => repo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-WRONG-OWNER",
                    ReceivingCustodianId = 99,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "other.branch",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 50,
                            PackagingUnitId = sheetUnitId,
                            UnitPrice = 500m
                        }
                    ]
                }));
            }

            // Reject receiving QUANTITY-tracked item using non-management PackagingUnitId
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<ValidationException>(() => repo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-WRONG-UNIT",
                    ReceivingCustodianId = 10,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "branch.clerk",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 10,
                            PackagingUnitId = boxUnitId,
                            UnitPrice = 500m
                        }
                    ]
                }));
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                Assert.Empty(await repo.ListStockReceiptsAsync());
                Assert.Empty((await repo.GetCustodianStockAsync(10)).QuantityBalances);
            }

            // Receive full batch of 100 into owner custodian 10
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await repo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-QTY-01",
                    ReceivingCustodianId = 10,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "branch.clerk",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 100,
                            PackagingUnitId = sheetUnitId,
                            UnitPrice = 500m
                        }
                    ]
                });
            }

            // Reject receiving 1 extra unit beyond PrintBatch.Quantity (100)
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<CustodyConflictException>(() => repo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-QTY-OVER",
                    ReceivingCustodianId = 10,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "branch.clerk",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 1,
                            PackagingUnitId = sheetUnitId,
                            UnitPrice = 500m
                        }
                    ]
                }));
            }

            // Reject allocating 101 units when only 100 are available
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<CustodyConflictException>(() => repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-QTY-OVER",
                    FromCustodianId = 10,
                    ToCustodianId = 11,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "branch.clerk",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 101,
                            PackagingUnitId = sheetUnitId
                        }
                    ]
                }));
            }

            // Allocate 35 units and confirm
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                allocationId = await repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-QTY-01",
                    FromCustodianId = 10,
                    ToCustodianId = 11,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "branch.clerk",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 35,
                            PackagingUnitId = sheetUnitId
                        }
                    ]
                });
            }

            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                Assert.True(await repo.ConfirmAllocationReceiptAsync(allocationId, 11, "officer.11"));
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var senderBalance = Assert.Single((await repo.GetCustodianStockAsync(10)).QuantityBalances);
                var recipientBalance = Assert.Single((await repo.GetCustodianStockAsync(11)).QuantityBalances);
                Assert.Equal((65, 0), (senderBalance.AvailableQuantity, senderBalance.InTransitQuantity));
                Assert.Equal((35, 0), (recipientBalance.AvailableQuantity, recipientBalance.InTransitQuantity));
            }
        }
        finally
        {
            DeleteDbFiles(dbPath);
        }
    }

    [Fact]
    public async Task Serial_boundary_and_state_conflicts_leave_database_and_changetracker_clean()
    {
        if (await ContainerTestRunner.TryRunInContainerAsync(typeof(AllocationTests), nameof(Serial_boundary_and_state_conflicts_leave_database_and_changetracker_clean)))
        {
            return;
        }

        var dbPath = NewTempDbPath();
        try
        {
            var (catalogOptions, custodyOptions) = CreateOptions(dbPath);
            long bookUnitId, templateId, batchId, lockedAllocationId, recoveredAllocationId;

            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                await MigrateSharedDatabaseAsync(catalogDb, custodyDb);

                var book = new PackagingUnit { Name = "Book" };
                var printer = new Printer { Name = "Printer", TaxCode = "0312345678" };
                var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "S-", SequenceLength = 4 };
                catalogDb.AddRange(book, printer, schema);
                await catalogDb.SaveChangesAsync();
                bookUnitId = book.Id;

                var catalogRepo = new CatalogRepository(catalogDb);
                templateId = await catalogRepo.CreateCertificateTemplateAsync(new PublicationTemplate
                {
                    Code = "T-LOCK",
                    Version = 1,
                    Name = "Locked Serial Test",
                    ItemKind = "CERTIFICATE",
                    Status = "ACTIVE",
                    ApprovedAt = new(2026, 12, 1),
                    PromulgationDecision = "QD-LOCK",
                    OwnershipScope = "HQ_SHARED",
                    DistributionUnitId = book.Id,
                    ManagementUnitId = book.Id
                }, new CertificateTemplateDetail
                {
                    TrackingMode = "SERIALIZED",
                    SerialSchemaId = schema.Id,
                    PlyCount = 1,
                    ContentMode = "BLANK"
                });

                batchId = await catalogRepo.RecordCompletedPrintBatchAsync(new PrintBatch
                {
                    TemplateId = templateId,
                    PrinterId = printer.Id,
                    PrintedOn = new(2026, 12, 5),
                    Quantity = 3,
                    QuantityUnitId = book.Id,
                    UnitCost = 100m,
                    Currency = "VND",
                    SerialFrom = "S-0001",
                    SerialTo = "S-0030",
                    Status = "COMPLETED"
                });
            }

            // Reject receipt falling outside PrintBatch serial span (S-0001..S-0035 vs S-0001..S-0030)
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<CustodyConflictException>(() => repo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-OUT-OF-BATCH",
                    ReceivingCustodianId = 1,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "hq",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 5,
                            PackagingUnitId = bookUnitId,
                            SerialFrom = "S-0001",
                            SerialTo = "S-0035",
                            UnitPrice = 100m
                        }
                    ]
                }));
            }

            // Reject receipt where serial count (30) is not divisible by book quantity (7)
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<ValidationException>(() => repo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-BAD-RATIO",
                    ReceivingCustodianId = 1,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "hq",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 7,
                            PackagingUnitId = bookUnitId,
                            SerialFrom = "S-0001",
                            SerialTo = "S-0030",
                            UnitPrice = 100m
                        }
                    ]
                }));
            }

            // Valid receipt (3 books = 30 serials) and valid first allocation (1 book = S-0011..S-0020)
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await repo.RecordStockReceiptAsync(new StockReceipt
                {
                    Code = "PN-LOCK-01",
                    ReceivingCustodianId = 1,
                    ReceivedOn = new(2026, 12, 6),
                    RecordedBy = "hq",
                    Lines =
                    [
                        new StockReceiptLine
                        {
                            PrintBatchId = batchId,
                            TemplateId = templateId,
                            Quantity = 3,
                            PackagingUnitId = bookUnitId,
                            SerialFrom = "S-0001",
                            SerialTo = "S-0030",
                            UnitPrice = 100m
                        }
                    ]
                });

                lockedAllocationId = await repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-LOCK-01",
                    FromCustodianId = 1,
                    ToCustodianId = 2,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "hq",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 1,
                            PackagingUnitId = bookUnitId,
                            SerialFrom = "S-0011",
                            SerialTo = "S-0020"
                        }
                    ]
                });
            }

            // Failed allocation overlapping IN_TRANSIT serials must clean ChangeTracker so a subsequent valid call on the same DbContext succeeds cleanly
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                var failedAllocation = new Allocation
                {
                    Code = "CP-LOCK-FAIL",
                    FromCustodianId = 1,
                    ToCustodianId = 3,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "hq",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 1,
                            PackagingUnitId = bookUnitId,
                            SerialFrom = "S-0015",
                            SerialTo = "S-0024"
                        }
                    ]
                };

                await Assert.ThrowsAsync<CustodyConflictException>(() => repo.CreateAllocationAsync(failedAllocation));
                Assert.Equal(0, failedAllocation.Id);
                Assert.Empty(custodyDb.ChangeTracker.Entries());

                recoveredAllocationId = await repo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-RECOVERED",
                    FromCustodianId = 1,
                    ToCustodianId = 3,
                    AllocatedOn = new(2026, 12, 7),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "hq",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 1,
                            PackagingUnitId = bookUnitId,
                            SerialFrom = "S-0001",
                            SerialTo = "S-0010"
                        }
                    ]
                });
            }

            // Wrong custodian confirmation rejected in its own DbContext
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<CustodyConflictException>(() =>
                    repo.ConfirmAllocationReceiptAsync(lockedAllocationId, 3, "intruder"));
            }

            // Correct custodian confirms in its own DbContext
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                Assert.True(await repo.ConfirmAllocationReceiptAsync(lockedAllocationId, 2, "custodian-2"));
                Assert.True(await repo.ConfirmAllocationReceiptAsync(recoveredAllocationId, 3, "custodian-3"));
            }

            // Second confirmation rejected in its own DbContext
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyDb, new CatalogRepository(catalogDb));
                await Assert.ThrowsAsync<CustodyConflictException>(() =>
                    repo.ConfirmAllocationReceiptAsync(lockedAllocationId, 2, "custodian-2"));
            }

            // Retiring template blocks allocating remaining stock S-0021..S-0030
            await using (var catalogDb = new CatalogDbContext(catalogOptions))
            await using (var custodyDb = new CustodyDbContext(custodyOptions))
            {
                var catalogRepo = new CatalogRepository(catalogDb);
                Assert.True(await catalogRepo.RetireCertificateTemplateAsync(templateId, default));

                var custodyRepo = new CustodyRepository(custodyDb, catalogRepo);
                await Assert.ThrowsAsync<CustodyConflictException>(() => custodyRepo.CreateAllocationAsync(new Allocation
                {
                    Code = "CP-RETIRED",
                    FromCustodianId = 1,
                    ToCustodianId = 2,
                    AllocatedOn = new(2026, 12, 8),
                    Status = "PENDING_CONFIRMATION",
                    RecordedBy = "hq",
                    Lines =
                    [
                        new AllocationLine
                        {
                            TemplateId = templateId,
                            Quantity = 1,
                            PackagingUnitId = bookUnitId,
                            SerialFrom = "S-0021",
                            SerialTo = "S-0030"
                        }
                    ]
                }));
            }

            await using (var catalogReader = new CatalogDbContext(catalogOptions))
            await using (var custodyReader = new CustodyDbContext(custodyOptions))
            {
                var repo = new CustodyRepository(custodyReader, new CatalogRepository(catalogReader));
                var allocations = await repo.ListAllocationsAsync();
                Assert.Equal(["CP-LOCK-01", "CP-RECOVERED"], allocations.Select(a => a.Code).ToArray());

                var senderRemaining = Assert.Single((await repo.GetCustodianStockAsync(1)).SerialHoldings);
                Assert.Equal(("S-0021", "S-0030", "AVAILABLE"),
                    (senderRemaining.SerialFrom, senderRemaining.SerialTo, senderRemaining.Status));

                var custodian2 = Assert.Single((await repo.GetCustodianStockAsync(2)).SerialHoldings);
                Assert.Equal(("S-0011", "S-0020", "AVAILABLE"),
                    (custodian2.SerialFrom, custodian2.SerialTo, custodian2.Status));

                var custodian3 = Assert.Single((await repo.GetCustodianStockAsync(3)).SerialHoldings);
                Assert.Equal(("S-0001", "S-0010", "AVAILABLE"),
                    (custodian3.SerialFrom, custodian3.SerialTo, custodian3.Status));
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            DeleteDbFiles(dbPath);
        }
    }

    private static (DbContextOptions<CatalogDbContext> Catalog, DbContextOptions<CustodyDbContext> Custody) CreateOptions(string dbPath)
    {
        var connectionString = $"Data Source={dbPath}";
        return (
            new DbContextOptionsBuilder<CatalogDbContext>().UseSqlite(connectionString).Options,
            new DbContextOptionsBuilder<CustodyDbContext>().UseSqlite(connectionString).Options);
    }

    private static async Task MigrateSharedDatabaseAsync(CatalogDbContext catalogDb, CustodyDbContext custodyDb)
    {
        await catalogDb.Database.MigrateAsync();
        await custodyDb.Database.MigrateAsync();
    }

    private static string NewTempDbPath() =>
        Path.Combine(Path.GetTempPath(), $"qlac-custody-{Guid.NewGuid():N}.db");

    private static void DeleteDbFiles(string dbPath)
    {
        SqliteConnection.ClearAllPools();
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            var candidate = dbPath + suffix;
            if (File.Exists(candidate))
            {
                File.Delete(candidate);
            }
        }
    }
}

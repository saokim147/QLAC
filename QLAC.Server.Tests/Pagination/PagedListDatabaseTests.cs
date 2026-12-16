using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using Xunit;

namespace QLAC.Server.Tests.Pagination;

public class PagedListDatabaseTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private ModuleTestDatabase _database = null!;
    private long _templateId;
    private long _printerId;
    private long _unitId;

    public async Task InitializeAsync()
    {
        _database = await host.CreateDatabaseAsync();
        var unit = new PackagingUnit { Name = "Sheet" };
        var printer = new Printer { Name = "Printer", TaxCode = "123" };
        await _database.SeedCatalogAsync(unit, printer);

        await using (var scope = _database.CreateScope())
        {
            _templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
                Code: "PAGE",
                Version: 1,
                Name: "Paged certificate",
                PromulgationDecision: "QD-01",
                ApprovedAt: new DateOnly(2026, 12, 10),
                OwnershipScope: "HQ_SHARED",
                DistributionUnitId: unit.Id,
                ManagementUnitId: unit.Id,
                TrackingMode: "QUANTITY",
                PlyCount: 1,
                ContentMode: "BLANK"));
        }

        _printerId = printer.Id;
        _unitId = unit.Id;
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }

    [Fact]
    public async Task ToPagedListAsync_returns_the_requested_slice_and_the_whole_count()
    {
        await AddBatchesAsync(12);

        await using var db = _database.CreateCatalogContext();
        var page = await db.PrintBatches
            .AsNoTracking()
            .OrderBy(b => b.Id)
            .ToPagedListAsync(new PagedQuery(2, 5));

        // One batch per day of December, so the slice is identifiable without depending on identity values.
        Assert.Equal(Enumerable.Range(6, 5).Select(day => new DateOnly(2026, 12, day)), page.Items.Select(b => b.PrintedOn));
        Assert.Equal((2, 5, 12, 3), (page.Page, page.PageSize, page.TotalCount, page.TotalPages));
        Assert.True(page.HasPreviousPage);
        Assert.True(page.HasNextPage);
    }

    [Fact]
    public async Task ToPagedListAsync_on_a_filtered_source_counts_only_the_matching_rows()
    {
        await AddBatchesAsync(12);

        await using var db = _database.CreateCatalogContext();
        var page = await db.PrintBatches
            .AsNoTracking()
            .Where(b => b.PrintedOn >= new DateOnly(2026, 12, 9))
            .OrderBy(b => b.Id)
            .ToPagedListAsync(new PagedQuery(1, 2));

        Assert.Equal(4, page.TotalCount);
        Assert.Equal(
            new[] { new DateOnly(2026, 12, 9), new DateOnly(2026, 12, 10) },
            page.Items.Select(b => b.PrintedOn));
        Assert.True(page.HasNextPage);
    }

    [Fact]
    public async Task ToPagedListAsync_on_an_empty_source_returns_an_empty_page()
    {
        await using var db = _database.CreateCatalogContext();
        var page = await db.PrintBatches.AsNoTracking().OrderBy(b => b.Id).ToPagedListAsync(new PagedQuery(1, 20));

        Assert.Empty(page.Items);
        Assert.Equal((0, 0), (page.TotalCount, page.TotalPages));
    }

    private async Task AddBatchesAsync(int count)
    {
        await using var db = _database.CreateCatalogContext();
        db.PrintBatches.AddRange(Enumerable.Range(1, count).Select(day => new PrintBatch
        {
            TemplateId = _templateId,
            PrinterId = _printerId,
            QuantityUnitId = _unitId,
            Quantity = 100,
            Currency = "VND",
            PrintedOn = new(2026, 12, day),
            UnitCost = 1,
            Status = "COMPLETED"
        }));
        await db.SaveChangesAsync();
    }
}

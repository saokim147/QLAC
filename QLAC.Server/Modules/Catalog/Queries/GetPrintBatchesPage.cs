using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Data;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record PrintBatchQuery(
    int? Page = null,
    int? PageSize = null,
    long? TemplateId = null,
    long? PrinterId = null,
    DateOnly? PrintedFrom = null,
    DateOnly? PrintedTo = null);

public sealed record PrintBatchPage(
    IReadOnlyList<PrintBatch> Items,
    int Page,
    int PageSize,
    long TotalCount,
    decimal TotalCost) : PagedList<PrintBatch>(Items, Page, PageSize, TotalCount);

public static class GetPrintBatchesPageHandler
{
    public static async Task<PrintBatchPage> Handle(
        PrintBatchQuery query,
        CatalogDbContext db,
        IMessageBus bus,
        CancellationToken ct)
    {
        var batches = db.PrintBatches.AsNoTracking();

        if (query.TemplateId is { } templateId)
        {
            batches = batches.Where(x => x.TemplateId == templateId);
        }

        if (query.PrinterId is { } printerId)
        {
            batches = batches.Where(x => x.PrinterId == printerId);
        }

        if (query.PrintedFrom is { } printedFrom)
        {
            batches = batches.Where(x => x.PrintedOn >= printedFrom);
        }

        if (query.PrintedTo is { } printedTo)
        {
            batches = batches.Where(x => x.PrintedOn <= printedTo);
        }

        var page = await batches
            .OrderByDescending(x => x.Id)
            .ToPagedListAsync(PagedQuery.Resolve(query.Page, query.PageSize), ct);
        var totalCost = await batches.SumAsync(x => x.Quantity * x.UnitCost, ct);

        await PrintBatchReceivingReader.FillAsync(page.Items, db, bus, ct);
        return new PrintBatchPage(page.Items, page.Page, page.PageSize, page.TotalCount, totalCost);
    }
}

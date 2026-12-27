using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public enum PrinterSort { Id, Name, TaxCode, Status }

public sealed record PrinterQuery(
    int? Page = null,
    int? PageSize = null,
    string? Search = null,
    string? Status = null,
    string? Sort = null,
    bool? Desc = null)
{
    public PrinterSort ResolveSortKey() => Sort?.Trim().ToLowerInvariant() switch
    {
        null or "" or "id" => PrinterSort.Id,
        "name" => PrinterSort.Name,
        "taxcode" => PrinterSort.TaxCode,
        "status" => PrinterSort.Status,
        _ => throw new ValidationException([new ValidationFailure("Sort", "Sort must be one of: id, name, taxCode, status.")]),
    };
}

public sealed class PrinterQueryValidator : AbstractValidator<PrinterQuery>
{
    public PrinterQueryValidator()
    {
        RuleFor(x => x.Sort)
            .Must(s => string.IsNullOrWhiteSpace(s) || s.Trim().ToLowerInvariant() is "id" or "name" or "taxcode" or "status")
            .WithMessage("Sort must be one of: id, name, taxCode, status.");
    }
}

public static class GetPrintersPageHandler
{
    public static Task<PagedList<Printer>> Handle(
        PrinterQuery query,
        CatalogDbContext db,
        CancellationToken ct)
    {
        var printers = db.Printers.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var pattern = Contains(query.Search);
            printers = printers.Where(x =>
                EF.Functions.ILike(x.Name, pattern) ||
                EF.Functions.ILike(x.TaxCode, pattern));
        }

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            printers = printers.Where(x => x.Status == query.Status);
        }

        var descending = query.Desc == true;
        IOrderedQueryable<Printer> sorted = (query.ResolveSortKey(), descending) switch
        {
            (PrinterSort.Name, false) => printers.OrderBy(x => x.Name),
            (PrinterSort.Name, true) => printers.OrderByDescending(x => x.Name),
            (PrinterSort.TaxCode, false) => printers.OrderBy(x => x.TaxCode),
            (PrinterSort.TaxCode, true) => printers.OrderByDescending(x => x.TaxCode),
            (PrinterSort.Status, false) => printers.OrderBy(x => x.Status),
            (PrinterSort.Status, true) => printers.OrderByDescending(x => x.Status),
            (_, false) => printers.OrderBy(x => x.Id),
            _ => printers.OrderByDescending(x => x.Id),
        };

        return sorted.ThenBy(x => x.Id).ToPagedListAsync(PagedQuery.Resolve(query.Page, query.PageSize), ct);
    }

    private static string Contains(string value) =>
        $"%{value.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
}

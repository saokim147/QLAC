using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public enum CertificateTemplateSort { Id, Code, Name, Status }

/// <summary>
/// Query of the certificate template list. Text filters are case-insensitive "contains" matches and
/// <see cref="Sort"/> (id, code, name or status) orders the page, ties broken by id.
/// </summary>
public sealed record CertificateTemplateQuery(
    int? Page = null,
    int? PageSize = null,
    string? Search = null,
    string? LineOfBusiness = null,
    string? TrackingMode = null,
    string? OwnershipScope = null,
    string? Status = null,
    string? Sort = null,
    bool? Desc = null)
{
    public CertificateTemplateSort ResolveSortKey() => Sort?.Trim().ToLowerInvariant() switch
    {
        null or "" or "id" => CertificateTemplateSort.Id,
        "code" => CertificateTemplateSort.Code,
        "name" => CertificateTemplateSort.Name,
        "status" => CertificateTemplateSort.Status,
        _ => throw new ValidationException([new ValidationFailure("Sort", "Sort must be one of: id, code, name, status.")]),
    };
}

public sealed class CertificateTemplateQueryValidator : AbstractValidator<CertificateTemplateQuery>
{
    public CertificateTemplateQueryValidator()
    {
        RuleFor(x => x.Sort)
            .Must(s => string.IsNullOrWhiteSpace(s) || s.Trim().ToLowerInvariant() is "id" or "code" or "name" or "status")
            .WithMessage("Sort must be one of: id, code, name, status.");
    }
}

public static class GetCertificateTemplatesPageHandler
{
    public static Task<PagedList<PublicationTemplate>> Handle(
        CertificateTemplateQuery query,
        CatalogDbContext db,
        CancellationToken ct)
    {
        var templates = db.PublicationTemplates
            .AsNoTracking()
            .AsSplitQuery()
            .Where(x => x.ItemKind == "CERTIFICATE")
            .Include(x => x.CertificateDetail)
            .Include(x => x.Images.OrderBy(i => i.SortOrder).ThenBy(i => i.Id))
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var pattern = Contains(query.Search);
            templates = templates.Where(x => EF.Functions.ILike(x.Code, pattern) || EF.Functions.ILike(x.Name, pattern));
        }

        if (!string.IsNullOrWhiteSpace(query.LineOfBusiness))
        {
            templates = templates.Where(x => EF.Functions.ILike(x.LineOfBusiness!, Contains(query.LineOfBusiness)));
        }

        if (!string.IsNullOrWhiteSpace(query.TrackingMode))
        {
            templates = templates.Where(x => x.CertificateDetail!.TrackingMode == query.TrackingMode);
        }

        if (!string.IsNullOrWhiteSpace(query.OwnershipScope))
        {
            templates = templates.Where(x => x.OwnershipScope == query.OwnershipScope);
        }

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            templates = templates.Where(x => x.Status == query.Status);
        }

        var descending = query.Desc == true;
        IOrderedQueryable<PublicationTemplate> sorted = (query.ResolveSortKey(), descending) switch
        {
            (CertificateTemplateSort.Code, false) => templates.OrderBy(x => x.Code),
            (CertificateTemplateSort.Code, true) => templates.OrderByDescending(x => x.Code),
            (CertificateTemplateSort.Name, false) => templates.OrderBy(x => x.Name),
            (CertificateTemplateSort.Name, true) => templates.OrderByDescending(x => x.Name),
            (CertificateTemplateSort.Status, false) => templates.OrderBy(x => x.Status),
            (CertificateTemplateSort.Status, true) => templates.OrderByDescending(x => x.Status),
            (_, false) => templates.OrderBy(x => x.Id),
            _ => templates.OrderByDescending(x => x.Id),
        };

        return sorted.ThenBy(x => x.Id).ToPagedListAsync(PagedQuery.Resolve(query.Page, query.PageSize), ct);
    }

    // '%' and '_' are escaped with PostgreSQL's default escape character.
    private static string Contains(string value) =>
        $"%{value.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
}

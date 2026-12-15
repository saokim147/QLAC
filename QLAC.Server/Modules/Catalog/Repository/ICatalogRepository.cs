using FluentValidation;
using FluentValidation.Results;
using QLAC.Server.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Repository;

public sealed record CatalogTemplateSnapshot(PublicationTemplate Template, SerialSchema? SerialSchema);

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
    public CertificateTemplateSort SortKey => Sort?.Trim().ToLowerInvariant() switch
    {
        null or "" or "id" => CertificateTemplateSort.Id,
        "code" => CertificateTemplateSort.Code,
        "name" => CertificateTemplateSort.Name,
        "status" => CertificateTemplateSort.Status,
        _ => throw new ValidationException([new ValidationFailure("Sort", "Sort must be one of: id, code, name, status.")]),
    };
}

public interface ICatalogRepository
{
    Task<long> CreateCertificateTemplateAsync(
        PublicationTemplate template,
        CertificateTemplateDetail detail,
        CancellationToken cancellationToken = default);

    Task<PagedList<PublicationTemplate>> GetCertificateTemplatesPageAsync(CertificateTemplateQuery query, CancellationToken ct);
    Task<PublicationTemplate[]> ListCertificateTemplatesAsync(CancellationToken ct);
    Task<PublicationTemplate?> GetCertificateTemplateAsync(long id, CancellationToken ct);
    Task<CatalogTemplateSnapshot?> GetTemplateSnapshotAsync(long id, CancellationToken ct = default);
    Task<bool> PackagingUnitExistsAsync(long id, CancellationToken ct = default);
    Task<bool> UpdateCertificateTemplateAsync(long id, PublicationTemplate replacement, CancellationToken ct);
    Task<bool> RetireCertificateTemplateAsync(long id, CancellationToken ct);

    Task<long> RecordCompletedPrintBatchAsync(PrintBatch batch, CancellationToken cancellationToken = default);
    Task<PrintBatch[]> ListPrintBatchesAsync(CancellationToken ct);
    Task<PrintBatch?> GetPrintBatchAsync(long id, CancellationToken ct);
    Task<bool> UpdatePrintBatchAsync(long id, PrintBatch replacement, CancellationToken ct);
    Task<bool> DeletePrintBatchAsync(long id, CancellationToken ct);
}

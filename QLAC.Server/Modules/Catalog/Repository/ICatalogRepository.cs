using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Repository;

public sealed record CatalogTemplateSnapshot(PublicationTemplate Template, SerialSchema? SerialSchema);

public interface ICatalogRepository
{
    Task<long> CreateCertificateTemplateAsync(
        PublicationTemplate template,
        CertificateTemplateDetail detail,
        CancellationToken cancellationToken = default);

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

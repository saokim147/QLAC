using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Repository;

public sealed class CatalogRepository(CatalogDbContext db) : ICatalogRepository
{
    public async Task<long> CreateCertificateTemplateAsync(
        PublicationTemplate template,
        CertificateTemplateDetail detail,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(detail);
        if (template.ItemKind != "CERTIFICATE" ||
            template.ApprovedAt is null ||
            string.IsNullOrWhiteSpace(template.PromulgationDecision))
            throw new ArgumentException("An approved certificate template requires a promulgation decision and approval date.", nameof(template));

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await EnsureSerialSchemaAvailableAsync(detail, null, cancellationToken);
        template.Status = "ACTIVE";
        template.CertificateDetail = detail;
        db.PublicationTemplates.Add(template);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return template.Id;
    }

    public Task<PublicationTemplate[]> ListCertificateTemplatesAsync(CancellationToken ct) =>
        CertificateTemplates.AsNoTracking().OrderBy(x => x.Id).ToArrayAsync(ct);

    public Task<PagedList<PublicationTemplate>> GetCertificateTemplatesPageAsync(CertificateTemplateQuery query, CancellationToken ct)
    {
        var templates = CertificateTemplates.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var pattern = Contains(query.Search);
            templates = templates.Where(x => EF.Functions.ILike(x.Code, pattern) || EF.Functions.ILike(x.Name, pattern));
        }
        if (!string.IsNullOrWhiteSpace(query.LineOfBusiness))
            templates = templates.Where(x => EF.Functions.ILike(x.LineOfBusiness!, Contains(query.LineOfBusiness)));
        if (!string.IsNullOrWhiteSpace(query.TrackingMode))
            templates = templates.Where(x => x.CertificateDetail!.TrackingMode == query.TrackingMode);
        if (!string.IsNullOrWhiteSpace(query.OwnershipScope))
            templates = templates.Where(x => x.OwnershipScope == query.OwnershipScope);
        if (!string.IsNullOrWhiteSpace(query.Status))
            templates = templates.Where(x => x.Status == query.Status);

        var descending = query.Desc == true;
        IOrderedQueryable<PublicationTemplate> sorted = (query.SortKey, descending) switch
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

    public Task<PublicationTemplate?> GetCertificateTemplateAsync(long id, CancellationToken ct) =>
        CertificateTemplates.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);

    public async Task<CatalogTemplateSnapshot?> GetTemplateSnapshotAsync(long id, CancellationToken ct = default)
    {
        var template = await db.PublicationTemplates.AsNoTracking()
            .Include(x => x.CertificateDetail)
            .SingleOrDefaultAsync(x => x.Id == id, ct);
        if (template is null)
        {
            return null;
        }

        SerialSchema? schema = null;
        if (template.CertificateDetail?.SerialSchemaId is { } schemaId)
        {
            schema = await db.SerialSchemas.AsNoTracking().SingleOrDefaultAsync(x => x.Id == schemaId, ct);
        }

        return new CatalogTemplateSnapshot(template, schema);
    }

    public Task<bool> PackagingUnitExistsAsync(long id, CancellationToken ct = default) =>
        db.PackagingUnits.AsNoTracking().AnyAsync(x => x.Id == id, ct);

    public async Task<bool> UpdateCertificateTemplateAsync(long id, PublicationTemplate replacement, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var template = await CertificateTemplates.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (template is null)
            return false;
        if (template.Status == "RETIRED")
            throw new CatalogConflictException("A retired certificate template cannot be updated.");

        var detail = template.CertificateDetail!;
        var replacementDetail = replacement.CertificateDetail!;
        if ((detail.TrackingMode != replacementDetail.TrackingMode ||
            detail.SerialSchemaId != replacementDetail.SerialSchemaId) &&
            await db.PrintBatches.AnyAsync(x => x.TemplateId == id, ct))
            throw new CatalogConflictException("Tracking mode and serial schema cannot change after printing.");

        await EnsureSerialSchemaAvailableAsync(replacementDetail, id, ct);

        replacement.Id = id;
        replacement.Status = template.Status;
        replacementDetail.TemplateId = id;
        db.Entry(template).CurrentValues.SetValues(replacement);
        db.Entry(detail).CurrentValues.SetValues(replacementDetail);

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> RetireCertificateTemplateAsync(long id, CancellationToken ct)
    {
        var template = await db.PublicationTemplates.SingleOrDefaultAsync(
            x => x.Id == id && x.ItemKind == "CERTIFICATE", ct);
        if (template is null)
            return false;

        template.Status = "RETIRED";
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<long> RecordCompletedPrintBatchAsync(PrintBatch batch,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await ValidateBatchTemplateAsync(batch, null, cancellationToken);
        batch.Status = "COMPLETED";
        db.PrintBatches.Add(batch);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return batch.Id;
    }

    public Task<PrintBatch[]> ListPrintBatchesAsync(CancellationToken ct) =>
        db.PrintBatches.AsNoTracking().OrderBy(x => x.Id).ToArrayAsync(ct);

    public Task<PrintBatch?> GetPrintBatchAsync(long id, CancellationToken ct) =>
        db.PrintBatches.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);

    public async Task<bool> UpdatePrintBatchAsync(long id, PrintBatch replacement, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var batch = await db.PrintBatches.FindAsync([id], ct);
        if (batch is null)
            return false;

        await ValidateBatchTemplateAsync(replacement, batch, ct);
        replacement.Id = id;
        replacement.Status = batch.Status;
        db.Entry(batch).CurrentValues.SetValues(replacement);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> DeletePrintBatchAsync(long id, CancellationToken ct)
    {
        var batch = await db.PrintBatches.FindAsync([id], ct);
        if (batch is null)
            return false;

        db.PrintBatches.Remove(batch);
        await db.SaveChangesAsync(ct);
        return true;
    }

    // '%' and '_' are escaped with PostgreSQL's default escape character.
    private static string Contains(string value) =>
        $"%{value.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";

    private IQueryable<PublicationTemplate> CertificateTemplates =>
        db.PublicationTemplates.Where(x => x.ItemKind == "CERTIFICATE").Include(x => x.CertificateDetail);

    private async Task EnsureSerialSchemaAvailableAsync(CertificateTemplateDetail detail,
        long? id,
        CancellationToken ct)
    {
        if (detail.SerialSchemaId is { } schemaId && await db.CertificateTemplateDetails.AnyAsync(d =>
            d.TemplateId != id && d.SerialSchemaId == schemaId &&
            db.PublicationTemplates.Any(t => t.Id == d.TemplateId && t.Status == "ACTIVE"), ct))
            throw new CatalogConflictException("The serial schema is already used by an active certificate template.");
    }

    private async Task ValidateBatchTemplateAsync(PrintBatch batch, PrintBatch? existing, CancellationToken ct)
    {
        if (batch.TemplateId is not { } templateId)
            return;

        var template = await db.PublicationTemplates.AsNoTracking()
            .Include(x => x.CertificateDetail)
            .SingleOrDefaultAsync(x => x.Id == templateId, ct) ?? throw new ValidationException([new ValidationFailure(nameof(batch.TemplateId), "Unknown template.")]);


        if (template.Status == "RETIRED" && existing?.TemplateId != templateId)
            throw new CatalogConflictException("A new print batch cannot be recorded against a retired template.");
        if (template.CertificateDetail is not { TrackingMode: "SERIALIZED", SerialSchemaId: { } schemaId })
            return;

        var schema = (await db.SerialSchemas.FindAsync([schemaId], ct))!;
        if (!MatchesSchema(batch.SerialFrom, schema) || !MatchesSchema(batch.SerialTo, schema) ||
            string.CompareOrdinal(batch.SerialFrom, batch.SerialTo) > 0)
            throw new ValidationException([new ValidationFailure(nameof(batch.SerialFrom),
                "Provide an ordered serial range matching the template's serial schema.")]);

        // With a fixed prefix, suffix, and sequence width, ordinal order is numeric order.
        var existingId = existing?.Id;
        if (await db.PrintBatches.AnyAsync(x => x.TemplateId == templateId && x.Id != existingId &&
            x.SerialFrom != null && x.SerialTo != null &&
            string.Compare(x.SerialFrom, batch.SerialTo) <= 0 && string.Compare(x.SerialTo, batch.SerialFrom) >= 0, ct))
            throw new CatalogConflictException("The serial range overlaps another print batch for this template.");
    }

    private static bool MatchesSchema(string? serial, SerialSchema schema) =>
        SerialNumberCodec.Matches(serial, schema);
}

internal sealed class CatalogConflictException(string message) : Exception(message);

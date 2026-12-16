using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

internal static class CatalogCommandRules
{
    public static async Task EnsureSerialSchemaAvailableAsync(
        CatalogDbContext db,
        CertificateTemplateDetail detail,
        long? templateId,
        CancellationToken ct)
    {
        if (detail.SerialSchemaId is { } schemaId && await db.CertificateTemplateDetails.AnyAsync(d =>
            d.TemplateId != templateId && d.SerialSchemaId == schemaId &&
            db.PublicationTemplates.Any(t => t.Id == d.TemplateId && t.Status == "ACTIVE"), ct))
        {
            throw new CatalogConflictException("The serial schema is already used by an active certificate template.");
        }
    }

    public static async Task ValidateBatchTemplateAsync(
        CatalogDbContext db,
        PrintBatch batch,
        PrintBatch? existing,
        CancellationToken ct)
    {
        if (batch.TemplateId is not { } templateId)
        {
            return;
        }

        var template = await db.PublicationTemplates.AsNoTracking()
            .Include(x => x.CertificateDetail)
            .SingleOrDefaultAsync(x => x.Id == templateId, ct)
            ?? throw new ValidationException([new ValidationFailure(nameof(batch.TemplateId), "Unknown template.")]);

        if (template.Status == "RETIRED" && existing?.TemplateId != templateId)
        {
            throw new CatalogConflictException("A new print batch cannot be recorded against a retired template.");
        }

        if (template.CertificateDetail is not { TrackingMode: "SERIALIZED", SerialSchemaId: { } schemaId })
        {
            return;
        }

        var schema = (await db.SerialSchemas.FindAsync([schemaId], ct))!;
        if (!SerialNumberCodec.Matches(batch.SerialFrom, schema) ||
            !SerialNumberCodec.Matches(batch.SerialTo, schema) ||
            string.CompareOrdinal(batch.SerialFrom, batch.SerialTo) > 0)
        {
            throw new ValidationException([new ValidationFailure(
                nameof(batch.SerialFrom),
                "Provide an ordered serial range matching the template's serial schema.")]);
        }

        // With a fixed prefix, suffix, and sequence width, ordinal order is numeric order.
        var existingId = existing?.Id;
        if (await db.PrintBatches.AnyAsync(x =>
            x.TemplateId == templateId &&
            x.Id != existingId &&
            x.SerialFrom != null &&
            x.SerialTo != null &&
            string.Compare(x.SerialFrom, batch.SerialTo) <= 0 &&
            string.Compare(x.SerialTo, batch.SerialFrom) >= 0, ct))
        {
            throw new CatalogConflictException("The serial range overlaps another print batch for this template.");
        }
    }
}

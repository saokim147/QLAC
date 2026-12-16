using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record CatalogTemplateSnapshot(PublicationTemplate Template, SerialSchema? SerialSchema);

public sealed record GetTemplateSnapshot(long Id);

public static class GetTemplateSnapshotHandler
{
    public static async Task<CatalogTemplateSnapshot?> Handle(
        GetTemplateSnapshot query,
        CatalogDbContext db,
        CancellationToken ct)
    {
        var template = await db.PublicationTemplates.AsNoTracking()
            .Include(x => x.CertificateDetail)
            .SingleOrDefaultAsync(x => x.Id == query.Id, ct);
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
}

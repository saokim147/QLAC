using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Storage;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record TemplateImageContent(StoredObject Stored, string FileName, string Sha256Hash);

public sealed record GetCertificateTemplateImageContent(long TemplateId, long ImageId);

public static class GetCertificateTemplateImageContentHandler
{
    public static async Task<TemplateImageContent?> Handle(
        GetCertificateTemplateImageContent query,
        CatalogDbContext db,
        IObjectStorage storage,
        CancellationToken ct)
    {
        var image = await db.PublicationTemplateImages
            .AsNoTracking()
            .Where(i => i.TemplateId == query.TemplateId && i.Id == query.ImageId)
            .Where(i => db.PublicationTemplates.Any(t => t.Id == i.TemplateId && t.ItemKind == "CERTIFICATE"))
            .SingleOrDefaultAsync(ct);

        if (image is null)
        {
            return null;
        }

        var stored = await storage.GetAsync(image.StorageKey, ct);
        return stored is null
            ? null
            : new TemplateImageContent(stored, image.FileName, image.Sha256Hash);
    }
}

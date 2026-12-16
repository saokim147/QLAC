using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record ListCertificateTemplates;

public static class ListCertificateTemplatesHandler
{
    public static Task<PublicationTemplate[]> Handle(
        ListCertificateTemplates _,
        CatalogDbContext db,
        CancellationToken ct) =>
        db.PublicationTemplates
            .AsNoTracking()
            .Where(x => x.ItemKind == "CERTIFICATE")
            .Include(x => x.CertificateDetail)
            .OrderBy(x => x.Id)
            .ToArrayAsync(ct);
}

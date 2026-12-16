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
            .AsSplitQuery()
            .Where(x => x.ItemKind == "CERTIFICATE")
            .Include(x => x.CertificateDetail)
            .Include(x => x.Images.OrderBy(i => i.SortOrder).ThenBy(i => i.Id))
            .OrderBy(x => x.Id)
            .ToArrayAsync(ct);
}

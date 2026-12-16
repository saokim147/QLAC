using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record GetCertificateTemplate(long Id);

public static class GetCertificateTemplateHandler
{
    public static Task<PublicationTemplate?> Handle(
        GetCertificateTemplate query,
        CatalogDbContext db,
        CancellationToken ct) =>
        db.PublicationTemplates
            .AsNoTracking()
            .Where(x => x.ItemKind == "CERTIFICATE")
            .Include(x => x.CertificateDetail)
            .Include(x => x.Images.OrderBy(i => i.SortOrder).ThenBy(i => i.Id))
            .SingleOrDefaultAsync(x => x.Id == query.Id, ct);
}

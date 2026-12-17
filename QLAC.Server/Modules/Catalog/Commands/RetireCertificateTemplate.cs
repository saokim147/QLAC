using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record RetireCertificateTemplate(long Id);

public static class RetireCertificateTemplateHandler
{
    public static async Task<bool> Handle(
        RetireCertificateTemplate command,
        CatalogDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var template = await db.PublicationTemplates.SingleOrDefaultAsync(
            x => x.Id == command.Id && x.ItemKind == "CERTIFICATE", ct);
        if (template is null)
        {
            return false;
        }

        CatalogCommandRules.EnsureActorCanMutateTemplate(
            actorAccessor.Current,
            template.OwnershipScope,
            template.OwnerUnitId);

        template.Status = "RETIRED";
        await db.SaveChangesAsync(ct);
        return true;
    }
}

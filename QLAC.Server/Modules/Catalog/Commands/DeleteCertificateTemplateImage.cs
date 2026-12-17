using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.BuildingBlocks.Storage;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record DeleteCertificateTemplateImage(long TemplateId, long ImageId);

public sealed class DeleteCertificateTemplateImageValidator : AbstractValidator<DeleteCertificateTemplateImage>
{
    public DeleteCertificateTemplateImageValidator()
    {
        RuleFor(x => x.TemplateId).GreaterThan(0);
        RuleFor(x => x.ImageId).GreaterThan(0);
    }
}

public static class DeleteCertificateTemplateImageHandler
{
    public static async Task<bool> Handle(
        DeleteCertificateTemplateImage command,
        CatalogDbContext db,
        IObjectStorage storage,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var template = await db.PublicationTemplates
            .Where(x => x.ItemKind == "CERTIFICATE")
            .SingleOrDefaultAsync(x => x.Id == command.TemplateId, ct);

        if (template is null)
        {
            return false;
        }

        CatalogCommandRules.EnsureActorCanMutateTemplate(
            actorAccessor.Current,
            template.OwnershipScope,
            template.OwnerUnitId);

        var image = await db.PublicationTemplateImages
            .SingleOrDefaultAsync(x => x.TemplateId == command.TemplateId && x.Id == command.ImageId, ct);

        if (image is null)
        {
            return false;
        }

        if (template.Status == "RETIRED")
        {
            throw new CatalogConflictException("A retired certificate template cannot modify images.");
        }

        if (await db.PrintBatches.AnyAsync(x => x.TemplateId == command.TemplateId, ct))
        {
            throw new CatalogConflictException("Certificate template images cannot change after printing.");
        }

        var storageKey = image.StorageKey;
        db.PublicationTemplateImages.Remove(image);
        await db.SaveChangesAsync(ct);
        await storage.DeleteAsync(storageKey, ct);
        return true;
    }
}

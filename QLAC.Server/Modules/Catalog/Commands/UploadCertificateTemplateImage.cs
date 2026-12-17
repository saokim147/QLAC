using System.Security.Cryptography;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.BuildingBlocks.Storage;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record UploadCertificateTemplateImage(
    long TemplateId,
    string Kind,
    string FileName,
    byte[] Content,
    int? PlyNumber = null,
    string? Caption = null,
    int? SortOrder = null);

public sealed class UploadCertificateTemplateImageValidator : AbstractValidator<UploadCertificateTemplateImage>
{
    public UploadCertificateTemplateImageValidator()
    {
        RuleFor(x => x.TemplateId).GreaterThan(0);
        RuleFor(x => x.Kind)
            .Must(k => k is "FRONT" or "BACK" or "PLY" or "SPECIMEN")
            .WithMessage("Use FRONT, BACK, PLY, or SPECIMEN.");
        RuleFor(x => x.PlyNumber)
            .NotNull()
            .GreaterThan(0)
            .When(x => x.Kind == "PLY")
            .WithMessage("Ply number is required when image kind is PLY.");
        RuleFor(x => x.PlyNumber)
            .Null()
            .When(x => x.Kind != "PLY")
            .WithMessage("Ply number is only allowed when image kind is PLY.");
        RuleFor(x => x.Caption).MaximumLength(200);
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255);
        RuleFor(x => x.Content)
            .NotEmpty().WithMessage("Image content cannot be empty.")
            .Must(c => c.Length <= TemplateImageFormat.MaxImageBytes)
            .WithMessage("Image size must not exceed 5 MB.")
            .Must(c => TemplateImageFormat.TryDetect(c, out _, out _))
            .WithMessage("Only PNG, JPEG, and WebP images are supported.");
    }
}

public static class UploadCertificateTemplateImageHandler
{
    public static async Task<PublicationTemplateImage?> Handle(
        UploadCertificateTemplateImage command,
        CatalogDbContext db,
        IObjectStorage storage,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var template = await db.PublicationTemplates
            .Where(x => x.ItemKind == "CERTIFICATE")
            .Include(x => x.CertificateDetail)
            .Include(x => x.Images)
            .SingleOrDefaultAsync(x => x.Id == command.TemplateId, ct);

        if (template is null)
        {
            return null;
        }

        CatalogCommandRules.EnsureActorCanMutateTemplate(
            actorAccessor.Current,
            template.OwnershipScope,
            template.OwnerUnitId);

        if (template.Status == "RETIRED")
        {
            throw new CatalogConflictException("A retired certificate template cannot modify images.");
        }

        if (await db.PrintBatches.AnyAsync(x => x.TemplateId == command.TemplateId, ct))
        {
            throw new CatalogConflictException("Certificate template images cannot change after printing.");
        }

        if (command.Kind == "PLY" &&
            template.CertificateDetail is not null &&
            command.PlyNumber > template.CertificateDetail.PlyCount)
        {
            throw new CatalogConflictException(
                $"Ply number cannot exceed template ply count ({template.CertificateDetail.PlyCount}).");
        }

        if (command.Kind is "FRONT" or "BACK" &&
            template.Images.Any(i => i.Kind == command.Kind))
        {
            throw new CatalogConflictException(
                $"Template already has a {command.Kind} image. Delete the existing image before uploading a replacement.");
        }

        if (command.Kind == "PLY" &&
            template.Images.Any(i => i.Kind == "PLY" && i.PlyNumber == command.PlyNumber))
        {
            throw new CatalogConflictException(
                $"Template already has an image for ply {command.PlyNumber}. Delete the existing image before uploading a replacement.");
        }

        if (!TemplateImageFormat.TryDetect(command.Content, out var contentType, out var extension))
        {
            throw new ArgumentException("Unsupported image format.", nameof(command));
        }

        var safeFileName = Path.GetFileName(command.FileName.Trim());
        if (string.IsNullOrWhiteSpace(safeFileName))
        {
            safeFileName = $"image{extension}";
        }

        var storageKey = $"templates/{command.TemplateId}/{Guid.NewGuid():N}{extension}";
        var sha256 = Convert.ToHexStringLower(SHA256.HashData(command.Content));
        var nextSortOrder = command.SortOrder ?? DefaultSortOrder(command.Kind, command.PlyNumber);

        var image = new PublicationTemplateImage
        {
            TemplateId = command.TemplateId,
            Kind = command.Kind,
            PlyNumber = command.PlyNumber,
            Caption = string.IsNullOrWhiteSpace(command.Caption) ? null : command.Caption.Trim(),
            StorageKey = storageKey,
            FileName = safeFileName,
            ContentType = contentType,
            ByteSize = command.Content.Length,
            Sha256Hash = sha256,
            SortOrder = nextSortOrder,
            UploadedAt = DateTimeOffset.UtcNow
        };

        await using (var stream = new MemoryStream(command.Content, writable: false))
        {
            await storage.PutAsync(storageKey, stream, contentType, ct);
        }

        try
        {
            db.PublicationTemplateImages.Add(image);
            await db.SaveChangesAsync(ct);
            return image;
        }
        catch
        {
            await storage.DeleteAsync(storageKey, CancellationToken.None);
            throw;
        }
    }

    private static int DefaultSortOrder(string kind, int? plyNumber) => kind switch
    {
        "FRONT" => 10,
        "BACK" => 20,
        "PLY" => 100 + (plyNumber ?? 0),
        _ => 200
    };
}

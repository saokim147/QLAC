using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Queries;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record UpdateCertificateTemplate(long Id, CreateCertificateTemplateRequest Template);

public sealed class UpdateCertificateTemplateValidator : AbstractValidator<UpdateCertificateTemplate>
{
    public UpdateCertificateTemplateValidator()
    {
        RuleFor(x => x.Template).SetValidator(new CreateCertificateTemplateValidator());
        RuleFor(x => x.Template.ReplacesTemplateId).NotEqual(x => x.Id)
            .WithMessage("A certificate template cannot replace itself.");
    }
}

public static class UpdateCertificateTemplateHandler
{
    public static async Task<bool> Handle(
        UpdateCertificateTemplate command,
        CatalogDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        CatalogCommandRules.EnsureActorCanMutateTemplate(
            actor,
            command.Template.OwnershipScope,
            command.Template.OwnerUnitId);

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var template = await db.PublicationTemplates
            .Where(x => x.ItemKind == "CERTIFICATE")
            .Include(x => x.CertificateDetail)
            .SingleOrDefaultAsync(x => x.Id == command.Id, ct);
        if (template is null)
        {
            return false;
        }

        CatalogCommandRules.EnsureActorCanMutateTemplate(actor, template.OwnershipScope, template.OwnerUnitId);

        if (template.Status == "RETIRED")
        {
            throw new CatalogConflictException("A retired certificate template cannot be updated.");
        }

        var replacement = CreateCertificateTemplateHandler.ToTemplate(command.Template);
        var detail = template.CertificateDetail!;
        var replacementDetail = replacement.CertificateDetail!;

        if ((detail.TrackingMode != replacementDetail.TrackingMode ||
            detail.SerialSchemaId != replacementDetail.SerialSchemaId) &&
            (await db.PrintBatches.AnyAsync(x => x.TemplateId == command.Id, ct) ||
            await bus.InvokeAsync<bool>(new CheckTemplateStockReceived(command.Id), ct)))
        {
            throw new CatalogConflictException("Tracking mode and serial schema cannot change after printing or receiving stock.");
        }

        await CatalogCommandRules.EnsureSerialSchemaAvailableAsync(db, replacementDetail, command.Id, ct);

        replacement.Id = command.Id;
        replacement.Status = template.Status;
        replacementDetail.TemplateId = command.Id;
        db.Entry(template).CurrentValues.SetValues(replacement);
        db.Entry(detail).CurrentValues.SetValues(replacementDetail);

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}

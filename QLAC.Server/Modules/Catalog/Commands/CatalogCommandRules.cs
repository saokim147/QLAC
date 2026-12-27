using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Queries;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Commands;

internal static class CatalogCommandRules
{
    public static void EnsureActorCanMutatePrinter(ActorContext actor)
    {
        actor.Require(Permissions.CatalogWrite);

        if (!actor.Can(Permissions.CatalogWrite, ActorContext.HeadquartersCustodianId))
        {
            throw new ForbiddenAccessException("Only Headquarters (#1) catalog editors can modify printers.");
        }
    }

    public static void EnsureActorCanMutateTemplate(
        ActorContext actor,
        string ownershipScope,
        long? ownerUnitId)
    {
        actor.Require(Permissions.CatalogWrite);

        if (actor.ActsForAllCustodians)
        {
            return;
        }

        if (ownershipScope == "HQ_SHARED")
        {
            if (!actor.Can(Permissions.CatalogWrite, ActorContext.HeadquartersCustodianId))
            {
                throw new ForbiddenAccessException("Only Headquarters (#1) catalog editors can modify HQ-shared templates.");
            }

            return;
        }

        if (ownershipScope == "BRANCH_LOCKED")
        {
            if (ownerUnitId is not { } unitId || !actor.Can(Permissions.CatalogWrite, unitId))
            {
                throw new ForbiddenAccessException("You can only modify branch-locked templates owned by units your permission covers.");
            }

            return;
        }

        throw new ForbiddenAccessException("Unsupported template ownership scope.");
    }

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

    public static async Task EnsureBatchStockNotReceivedAsync(IMessageBus bus, long batchId, CancellationToken ct)
    {
        if (await bus.InvokeAsync<bool>(new CheckPrintBatchStockReceived(batchId), ct))
        {
            throw new CatalogConflictException(CatalogConflictException.PrintBatchStockReceived);
        }
    }

    public static async Task ValidateBatchTemplateAsync(
        CatalogDbContext db,
        PrintBatch batch,
        PrintBatch? existing,
        ActorContext actor,
        CancellationToken ct)
    {
        actor.Require(Permissions.CatalogWrite);

        var printer = await db.Printers.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == batch.PrinterId, ct);
        if (printer is { Status: "RETIRED" } && existing?.PrinterId != batch.PrinterId)
        {
            throw new CatalogConflictException("A new print batch cannot be recorded against a retired printer.");
        }

        if (existing?.TemplateId is { } existingTemplateId && existingTemplateId != batch.TemplateId)
        {
            var existingTemplate = await db.PublicationTemplates.AsNoTracking()
                .SingleOrDefaultAsync(x => x.Id == existingTemplateId, ct);
            if (existingTemplate is not null)
            {
                EnsureActorCanMutateTemplate(actor, existingTemplate.OwnershipScope, existingTemplate.OwnerUnitId);
            }
        }

        if (batch.TemplateId is not { } templateId)
        {
            return;
        }

        var template = await db.PublicationTemplates.AsNoTracking()
            .Include(x => x.CertificateDetail)
            .SingleOrDefaultAsync(x => x.Id == templateId, ct)
            ?? throw new ValidationException([new ValidationFailure(nameof(batch.TemplateId), "Unknown template.")]);

        EnsureActorCanMutateTemplate(actor, template.OwnershipScope, template.OwnerUnitId);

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

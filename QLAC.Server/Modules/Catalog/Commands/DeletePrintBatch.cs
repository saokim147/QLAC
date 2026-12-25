using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record DeletePrintBatch(long Id);

public static class DeletePrintBatchHandler
{
    public static async Task<bool> Handle(
        DeletePrintBatch command,
        CatalogDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.CanEditCatalog)
        {
            throw new ForbiddenAccessException("Catalog editing permission is required.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await PrintBatchLock.ForChangeAsync(db.Database, command.Id, ct);
        var batch = await db.PrintBatches.FindAsync([command.Id], ct);
        if (batch is null)
        {
            return false;
        }

        if (batch.TemplateId is { } templateId)
        {
            var template = await db.PublicationTemplates.AsNoTracking()
                .SingleOrDefaultAsync(x => x.Id == templateId, ct);
            if (template is not null)
            {
                CatalogCommandRules.EnsureActorCanMutateTemplate(actor, template.OwnershipScope, template.OwnerUnitId);
            }
        }

        await CatalogCommandRules.EnsureBatchStockNotReceivedAsync(bus, command.Id, ct);
        db.PrintBatches.Remove(batch);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}

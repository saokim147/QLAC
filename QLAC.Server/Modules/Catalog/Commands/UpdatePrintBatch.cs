using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record UpdatePrintBatch(long Id, WritePrintBatchRequest Batch);

public sealed class UpdatePrintBatchValidator : AbstractValidator<UpdatePrintBatch>
{
    public UpdatePrintBatchValidator() => RuleFor(x => x.Batch).SetValidator(new WritePrintBatchValidator());
}

public static class UpdatePrintBatchHandler
{
    public static async Task<bool> Handle(
        UpdatePrintBatch command,
        CatalogDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await PrintBatchLock.ForChangeAsync(db.Database, command.Id, ct);
        var batch = await db.PrintBatches.FindAsync([command.Id], ct);
        if (batch is null)
        {
            return false;
        }

        var replacement = command.Batch.ToBatch();
        await CatalogCommandRules.ValidateBatchTemplateAsync(db, replacement, batch, actorAccessor.Current, ct);
        await CatalogCommandRules.EnsureBatchStockNotReceivedAsync(bus, command.Id, ct);
        replacement.Id = command.Id;
        replacement.Status = batch.Status;
        db.Entry(batch).CurrentValues.SetValues(replacement);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}
